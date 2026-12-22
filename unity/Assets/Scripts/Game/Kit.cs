using System;
using UnityEngine;
using UnityEngine.Events;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace SplitRush
{
    /// <summary>
    /// Builds the cream and ink screens piece by piece. Every piece hangs from a corner, edge or the middle of its
    /// parent, given as (0 to 1, 0 to 1), and x and y run inwards from there: right and up.
    /// </summary>
    public sealed class Kit
    {
        public static readonly Vector2 TopLeft = new Vector2(0, 1), Top = new Vector2(0.5f, 1), TopRight = Vector2.one, Left = new Vector2(0, 0.5f), Middle = new Vector2(0.5f, 0.5f);
        public static readonly Vector2 Right = new Vector2(1, 0.5f), BottomLeft = Vector2.zero, Bottom = new Vector2(0.5f, 0), BottomRight = new Vector2(1, 0);
        private const float Line = 4;

        private readonly Font title, body;
        private readonly Sprite round;
        /// <summary>Called on every button press, for the click sound.</summary>
        private readonly Action click;

        public Kit(Font title, Font body, Texture2D circle, Action click)
        {
            this.title = title;
            this.body = body;
            this.click = click;
            float half = circle.width / 2f;
            round = Sprite.Create(circle, new Rect(0, 0, circle.width, circle.height), Middle, 100, 0, SpriteMeshType.FullRect, Vector4.one * (half - 1));
        }

        public RectTransform Box(Transform parent, string name, Vector2 corner, float x, float y, float w, float h)
        {
            var t = (RectTransform)new GameObject(name, typeof(RectTransform)).transform;
            t.SetParent(parent, false);
            t.anchorMin = t.anchorMax = t.pivot = corner;
            t.anchoredPosition = new Vector2(x, y);
            t.sizeDelta = new Vector2(w, h);
            return t;
        }

        /// <summary>Covers the whole parent.</summary>
        public RectTransform Sheet(Transform parent, string name)
        {
            var t = Box(parent, name, Middle, 0, 0, 0, 0);
            t.anchorMin = Vector2.zero;
            t.anchorMax = Vector2.one;
            return t;
        }

        public Image Shape(Transform parent, string name, Vector2 corner, float x, float y, float w, float h, Color colour, float radius)
        {
            var i = Box(parent, name, corner, x, y, w, h).gameObject.AddComponent<Image>();
            i.sprite = round;
            i.type = Image.Type.Sliced;
            i.pixelsPerUnitMultiplier = round.border.x / Mathf.Max(1, radius);
            i.color = colour;
            i.raycastTarget = false;
            return i;
        }

        /// <summary>A filled shape with an ink line round it, standing on a thick ink edge. Returns the filling.</summary>
        public Image Panel(Transform parent, string name, Vector2 corner, float x, float y, float w, float h, Color colour, float radius, float edge = 7)
        {
            var ink = Shape(parent, name, corner, x, y - edge * corner.y, w, h + edge, Tint.Ink, radius);
            return Shape(ink.transform, "Fill", Top, 0, -Line, w - Line * 2, h - Line * 2, colour, radius - Line);
        }

        public Text Label(Transform parent, string name, Vector2 corner, float x, float y, float w, float h, string text, int size, Color colour, TextAnchor align = TextAnchor.MiddleLeft, bool big = false, float ink = 0)
        {
            var t = Box(parent, name, corner, x, y, w, h).gameObject.AddComponent<Text>();
            t.font = big ? title : body;
            t.fontSize = size;
            t.color = colour;
            t.alignment = align;
            t.text = text;
            t.raycastTarget = false;
            t.horizontalOverflow = ink > 0 ? HorizontalWrapMode.Overflow : HorizontalWrapMode.Wrap;
            t.verticalOverflow = VerticalWrapMode.Overflow;
            if (ink > 0) t.gameObject.AddComponent<InkLine>().width = ink;
            return t;
        }

        public RawImage Picture(Transform parent, string name, Vector2 corner, float x, float y, float w, float h, Texture picture)
        {
            var i = Box(parent, name, corner, x, y, w, h).gameObject.AddComponent<RawImage>();
            i.texture = picture;
            i.raycastTarget = false;
            return i;
        }

        /// <summary>Returns the filling, so its colour can show what is picked. The words are its first child.</summary>
        public Image Button(Transform parent, string name, Vector2 corner, float x, float y, float w, float h, string text, int size, Color colour, UnityAction press, bool big = false)
        {
            var fill = Panel(parent, name, corner, x, y, w, h, colour, Mathf.Min(30, h / 2), big ? 5 : 0);
            Label(fill.transform, "Words", Middle, 0, 0, w - 12, h, text, size, Tint.Ink, TextAnchor.MiddleCenter, big);
            fill.raycastTarget = true;
            var b = fill.gameObject.AddComponent<Button>();
            b.targetGraphic = fill;
            // The space bar and arrows are for driving, not for walking through the buttons.
            b.navigation = new Navigation { mode = Navigation.Mode.None };
            b.onClick.AddListener(() =>
            {
                EventSystem.current.SetSelectedGameObject(null);
                click();
                press();
            });
            fill.gameObject.AddComponent<Springy>();
            return fill;
        }
    }

    /// <summary>A thick, even ink line round letters. Unity's own outline only has four corners.</summary>
    public sealed class InkLine : BaseMeshEffect
    {
        private const int Copies = 16;
        public float width = 3;
        private static readonly System.Collections.Generic.List<UIVertex> Letters = new System.Collections.Generic.List<UIVertex>(), All = new System.Collections.Generic.List<UIVertex>();

        public override void ModifyMesh(VertexHelper help)
        {
            if (!IsActive()) return;
            Letters.Clear();
            All.Clear();
            help.GetUIVertexStream(Letters);
            for (int i = 0; i < Copies; i++)
            {
                float a = i * Mathf.PI * 2 / Copies;
                var by = new Vector3(Mathf.Cos(a), Mathf.Sin(a)) * width;
                foreach (var letter in Letters)
                {
                    var v = letter;
                    v.position += by;
                    v.color = Tint.Ink;
                    All.Add(v);
                }
            }
            All.AddRange(Letters);
            help.Clear();
            help.AddUIVertexTriangleStream(All);
        }
    }

    /// <summary>Buttons grow a little under the pointer and squash when pressed.</summary>
    public sealed class Springy : MonoBehaviour, IPointerEnterHandler, IPointerExitHandler, IPointerDownHandler, IPointerUpHandler
    {
        private float goal = 1, size = 1, speed;

        public void OnPointerEnter(PointerEventData e) => goal = 1.04f;
        public void OnPointerExit(PointerEventData e) => goal = 1;
        public void OnPointerDown(PointerEventData e) => goal = 0.95f;
        public void OnPointerUp(PointerEventData e) => goal = 1;

        private void OnDisable()
        {
            goal = size = 1;
            speed = 0;
            transform.parent.localScale = Vector3.one;
        }

        private void Update()
        {
            float dt = Mathf.Min(0.03f, Time.unscaledDeltaTime);
            speed += ((goal - size) * 500 - speed * 18) * dt;
            size += speed * dt;
            transform.parent.localScale = Vector3.one * size;
        }
    }

    /// <summary>A button on a touch screen that does something for as long as it is held.</summary>
    public sealed class HoldButton : MonoBehaviour, IPointerDownHandler, IPointerUpHandler
    {
        public Action<bool> Held;
        public void OnPointerDown(PointerEventData e) => Held(true);
        public void OnPointerUp(PointerEventData e) => Held(false);
        private void OnDisable() => Held?.Invoke(false);
    }
}
