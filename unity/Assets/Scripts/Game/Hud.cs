using System;
using System.Collections.Generic;
using System.Linq;
using SplitRush.Sim;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace SplitRush
{
    /// <summary>Everything flat on the screen: the menu, the race display, the pause and results sheets, and the touch buttons.</summary>
    public sealed class Hud : MonoBehaviour
    {
        private const string Help =
            "<b>W</b> or up: accelerate     <b>S</b> or down: brake and reverse\n<b>A D</b> or left and right: steer     <b>Space</b> or Shift: hop and drift\n" +
            "<b>E</b> or X: use item     <b>F</b> or Z: throw it the other way\n<b>Q</b> or C: look behind     <b>R</b>: back to the road\n<b>P</b> or Esc: pause     <b>M</b>: sound on or off\n\n" +
            "Hold drift while turning. Sparks go teal, tangerine, then lilac. Let go for a bigger boost each time.\n\nTap drift in the air for a trick, and land with a boost.\n\n" +
            "Start holding the gas just as the countdown reaches 1.\n\nFizz drops raise your top speed, up to 10. A bonk costs you 3.\n\n" +
            "You can leave the road anywhere. Grass is slow, sandy tracks and lakes are quicker, and a boost ignores all of it.";

        public Font title, body;
        public Texture2D round, drop, map, rush;
        /// <summary>Item pictures in the order of ItemId, and faces in the order the drivers line up on the menu.</summary>
        public Texture2D[] items = Array.Empty<Texture2D>(), faces = Array.Empty<Texture2D>();
        /// <summary>Where a point of the island lands on the map: across = x + y * X, down = z + w * Z.</summary>
        public Vector4 mapping;

        public bool Calling => callLeft > 0;

        private Game game;
        private Kit kit;
        private Hints hints;
        private RectTransform menu, race, racing, paused, results, help, graphics, touch, stick, shoutBox;
        private Image[] driverButtons, levelButtons, qualityButtons, sharpButtons, viewButtons, effectButtons;
        private Image sound, itemRing;
        private Text motto, best, place, ordinal, lap, time, itemName, coins, shout, caller, hint, wrong, song, counter, effectNote, verdict, rhyme;
        private RawImage item, dropPicture, lines;
        private CanvasGroup callerBox, hintBox;
        private RectTransform back;
        private RectTransform[] dots;
        private Image[] dotFills;
        private readonly List<Image> rows = new List<Image>();
        private float callLeft, shoutAge = 9, shoutTime = 1, stray, placePop, coinPop, itemPop;
        private int shownPlace, shownCoins, shownItem;
        private string table;

        private static string Clock(double t) => $"{(int)(t / 60)}:{(t % 60).ToString("00.0", System.Globalization.CultureInfo.InvariantCulture)}";
        private static string Th(int n) => n switch { 1 => "st", 2 => "nd", 3 => "rd", _ => "th" };

        // ---- Building it ----

        public void Open(Game g)
        {
            game = g;
            hints = new Hints();
            kit = new Kit(title, body, round, g.sounds.Click);
            var canvas = gameObject.AddComponent<Canvas>();
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            var scale = gameObject.AddComponent<CanvasScaler>();
            scale.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scale.referenceResolution = new Vector2(1180, 700);
            scale.screenMatchMode = CanvasScaler.ScreenMatchMode.Expand;
            gameObject.AddComponent<GraphicRaycaster>();
            if (!EventSystem.current) new GameObject("Pointer", typeof(EventSystem), typeof(StandaloneInputModule));

            BuildRace();
            BuildMenu();
            BuildSheets();
            BuildGraphics();
            counter = kit.Label(kit.Sheet(transform, "Counter"), "Frames", Kit.BottomLeft, 22, 62, 260, 22, "", 15, Tint.Cream, TextAnchor.MiddleLeft, false, 2.5f);
        }

        private void BuildMenu()
        {
            menu = kit.Sheet(transform, "Menu");
            var logo = kit.Box(menu, "Logo", Kit.TopLeft, 56, -22, 220, 120);
            logo.localRotation = Quaternion.Euler(0, 0, 4);
            kit.Label(logo, "Split", Kit.TopLeft, 0, 0, 200, 60, "Split", 62, Tint.Lemon, TextAnchor.MiddleLeft, true, 4.5f);
            kit.Label(logo, "Rush", Kit.TopLeft, 36, -48, 200, 60, "Rush", 62, Tint.Cream, TextAnchor.MiddleLeft, true, 4.5f);

            var p = kit.Panel(menu, "Panel", Kit.TopLeft, 48, -140, 440, 430, Tint.Cream, 30).transform;
            kit.Label(p, "Pick", Kit.TopLeft, 18, -12, 380, 28, "Pick your driver", 22, Tint.Ink, TextAnchor.MiddleLeft, true);
            driverButtons = new Image[faces.Length];
            for (int i = 0; i < faces.Length; i++)
            {
                int me = i;
                driverButtons[i] = kit.Button(p, "Driver", Kit.TopLeft, 16 + i * 101, -46, 95, 96, "", 13, Tint.Cream, () => game.PickDriver(me));
                kit.Picture(driverButtons[i].transform, "Face", Kit.Top, 0, -4, 62, 62, faces[i]);
                kit.Label(driverButtons[i].transform, "Name", Kit.Bottom, 0, 5, 87, 20, game.view.racers[i].title, 12, Tint.Ink, TextAnchor.MiddleCenter);
            }
            motto = kit.Label(p, "Motto", Kit.TopLeft, 18, -148, 400, 24, "", 16, Tint.Ink);
            kit.Label(p, "Speed", Kit.TopLeft, 18, -178, 380, 28, "Bot speed", 22, Tint.Ink, TextAnchor.MiddleLeft, true);
            string[] levels = { "Gentle", "Quick", "Wild" };
            levelButtons = new Image[levels.Length];
            for (int i = 0; i < levels.Length; i++)
            {
                var d = (Difficulty)i;
                levelButtons[i] = kit.Button(p, levels[i], Kit.TopLeft, 16 + i * 135, -212, 128, 44, levels[i], 17, Tint.Cream, () => game.PickLevel(d));
            }
            kit.Button(p, "Race", Kit.TopLeft, 16, -268, 398, 54, "Race Spring Hollow", 25, Tint.Lemon, () => game.Begin(false), true);
            kit.Button(p, "Explore", Kit.TopLeft, 16, -334, 398, 40, "Explore the island", 17, Tint.Cream, () => game.Begin(true));
            kit.Button(p, "Help", Kit.TopLeft, 16, -380, 128, 38, "How to play", 15, Tint.Cream, () => help.gameObject.SetActive(true));
            kit.Button(p, "Graphics", Kit.TopLeft, 151, -380, 128, 38, "Graphics", 15, Tint.Cream, () => graphics.gameObject.SetActive(true));
            sound = kit.Button(p, "Sound", Kit.TopLeft, 286, -380, 128, 38, "", 15, Tint.Cream, () => { game.sounds.Mute(!game.sounds.Muted); Show(game.Screen); });
            best = kit.Label(menu, "Best", Kit.BottomRight, -28, 20, 400, 28, "", 17, Tint.Cream, TextAnchor.MiddleRight, false, 2.5f);
        }

        private void BuildRace()
        {
            race = kit.Sheet(transform, "Race");
            lines = kit.Picture(race, "Speed lines", Kit.Middle, 0, 0, 0, 0, rush);
            racing = kit.Sheet(race, "Racing");
            place = kit.Label(racing, "Place", Kit.TopLeft, 26, -14, 78, 110, "8", 116, Tint.Lemon, TextAnchor.MiddleLeft, true, 5);
            ordinal = kit.Label(racing, "Ordinal", Kit.TopLeft, 98, -24, 60, 44, "th", 40, Tint.Cream, TextAnchor.MiddleLeft, true, 4);
            kit.Label(racing, "Of", Kit.TopLeft, 99, -78, 60, 24, "of 8", 18, Tint.Cream, TextAnchor.MiddleLeft, false, 3);
            lap = kit.Label(racing, "Lap", Kit.TopRight, -92, -12, 200, 48, "", 40, Tint.Cream, TextAnchor.MiddleRight, true, 4);
            time = kit.Label(racing, "Time", Kit.TopRight, -92, -62, 200, 26, "", 21, Tint.Cream, TextAnchor.MiddleRight, false, 3);

            itemRing = kit.Panel(racing, "Item", Kit.Top, 0, -14, 92, 92, Tint.Cream, 46, 5);
            item = kit.Picture(itemRing.transform, "Picture", Kit.Middle, 0, 0, 64, 64, null);
            itemName = kit.Label(racing, "Item name", Kit.Top, 0, -114, 260, 24, "", 16, Tint.Cream, TextAnchor.MiddleCenter, false, 3);

            var pause = kit.Button(race, "Pause", Kit.TopRight, -20, -14, 50, 50, "", 20, Tint.Cream, () => { if (game.Mine.Finished == 0) game.Pause(true); });
            foreach (int side in new[] { -7, 7 }) kit.Shape(pause.transform, "Bar", Kit.Middle, side, 0, 8, 22, Tint.Ink, 3);

            const float wide = 224;
            var chart = kit.Picture(race, "Map", Kit.BottomRight, -16, 12, wide, wide, map);
            dots = new RectTransform[8];
            dotFills = new Image[8];
            for (int i = 7; i >= 0; i--)
            {
                float size = i == 0 ? 20 : 13;
                var ink = kit.Shape(chart.transform, "Kart", Kit.TopLeft, 0, 0, size, size, Tint.Ink, size / 2);
                ink.rectTransform.pivot = Kit.Middle;
                dotFills[i] = kit.Shape(ink.transform, "Fill", Kit.Middle, 0, 0, size - 5, size - 5, Color.white, size / 2);
                dots[i] = ink.rectTransform;
            }

            dropPicture = kit.Picture(race, "Fizz", Kit.BottomLeft, 22, 18, 40, 40, drop);
            coins = kit.Label(race, "Fizz count", Kit.BottomLeft, 68, 16, 80, 44, "0", 36, Tint.Cream, TextAnchor.MiddleLeft, true, 4);

            shoutBox = kit.Box(race, "Shout", new Vector2(0.5f, 0.7f), 0, 0, 900, 130);
            shout = kit.Label(shoutBox, "Words", Kit.Middle, 0, 0, 900, 130, "", 118, Tint.Lemon, TextAnchor.MiddleCenter, true, 7);
            caller = Bubble("Caller", 18, 520, 60, Tint.Ink, Tint.Cream, out callerBox);
            hint = Bubble("Hint", 92, 440, 42, Tint.Cream, Tint.Ink, out hintBox);
            wrong = kit.Label(race, "Wrong way", new Vector2(0.5f, 0.56f), 0, 0, 500, 60, "Turn around", 46, Tint.Coral, TextAnchor.MiddleCenter, true, 5);
            back = (RectTransform)kit.Button(race, "Back", new Vector2(0.5f, 0.42f), 0, 0, 260, 52, "Back to the road (R)", 19, Tint.Lemon, () => game.Race.Respawn(game.Mine)).transform.parent;

            touch = kit.Sheet(race, "Touch");
            var rail = kit.Shape(touch, "Steering", Kit.BottomLeft, 24, 84, 230, 96, new Color(0.17f, 0.18f, 0.43f, 0.35f), 48);
            stick = kit.Shape(rail.transform, "Thumb", Kit.Middle, 0, 0, 78, 78, Tint.Cream, 39).rectTransform;
            Hold("Drift", -24, 250, 112, Tint.Teal, on => game.Controls.TouchDrift = on);
            Hold("Item", -142, 330, 84, Tint.Lemon, on => game.Controls.TouchItem = on);
        }

        private Text Bubble(string name, float y, float w, float h, Color fill, Color words, out CanvasGroup group)
        {
            var box = kit.Panel(race, name, Kit.Bottom, 0, y, w, h, fill, 22, 0);
            group = box.transform.parent.gameObject.AddComponent<CanvasGroup>();
            group.alpha = 0;
            group.blocksRaycasts = false;
            return kit.Label(box.transform, "Words", Kit.Middle, 0, 0, w - 28, h, "", 17, words, TextAnchor.MiddleCenter);
        }

        private void Hold(string name, float x, float y, float size, Color colour, Action<bool> held)
        {
            var fill = kit.Panel(touch, name, Kit.BottomRight, x, y, size, size, colour, size / 2, 0);
            kit.Label(fill.transform, "Words", Kit.Middle, 0, 0, size, size, name, 21, Tint.Ink, TextAnchor.MiddleCenter);
            fill.raycastTarget = true;
            fill.gameObject.AddComponent<HoldButton>().Held = held;
        }

        private RectTransform Dim(string name)
        {
            var t = kit.Sheet(transform, name);
            t.gameObject.AddComponent<Image>().color = new Color(0.17f, 0.18f, 0.43f, 0.45f);
            return t;
        }

        private void BuildSheets()
        {
            paused = Dim("Paused");
            var p = kit.Panel(paused, "Panel", Kit.Middle, 0, 0, 440, 250, Tint.Cream, 30).transform;
            kit.Label(p, "Title", Kit.TopLeft, 20, -14, 300, 34, "Paused", 28, Tint.Ink, TextAnchor.MiddleLeft, true);
            kit.Button(p, "Resume", Kit.TopLeft, 16, -58, 398, 56, "Keep racing", 25, Tint.Lemon, () => game.Pause(false), true);
            kit.Button(p, "Restart", Kit.TopLeft, 16, -130, 128, 46, "Restart", 17, Tint.Cream, () => game.Begin(game.Roaming));
            kit.Button(p, "Graphics", Kit.TopLeft, 151, -130, 128, 46, "Graphics", 17, Tint.Cream, () => graphics.gameObject.SetActive(true));
            kit.Button(p, "Leave", Kit.TopLeft, 286, -130, 128, 46, "Leave", 17, Tint.Cream, () => game.ToMenu());
            song = kit.Label(p, "Song", Kit.TopLeft, 16, -188, 398, 44, "", 14, Tint.Ink, TextAnchor.MiddleCenter);

            results = kit.Sheet(transform, "Results");
            p = kit.Panel(results, "Panel", Kit.Right, -56, 0, 440, 540, Tint.Cream, 30).transform;
            verdict = kit.Label(p, "Verdict", Kit.TopLeft, 22, -14, 380, 46, "", 40, Tint.Ink, TextAnchor.MiddleLeft, true);
            rhyme = kit.Label(p, "Rhyme", Kit.TopLeft, 22, -64, 384, 46, "", 17, Tint.Ink);
            for (int i = 0; i < 8; i++)
            {
                var row = kit.Shape(p, "Row", Kit.TopLeft, 14, -118 - i * 38, 404, 35, Color.clear, 14);
                kit.Label(row.transform, "Place", Kit.Left, 12, 0, 24, 30, (i + 1).ToString(), 16, Tint.Ink);
                kit.Shape(row.transform, "Ring", Kit.Left, 40, 0, 18, 18, Tint.Ink, 9);
                kit.Shape(row.transform, "Colour", Kit.Left, 43, 0, 12, 12, Color.white, 6);
                kit.Label(row.transform, "Name", Kit.Left, 70, 0, 230, 30, "", 16, Tint.Ink);
                kit.Label(row.transform, "Time", Kit.Right, -14, 0, 100, 30, "", 16, Tint.Ink, TextAnchor.MiddleRight);
                rows.Add(row);
            }
            kit.Button(p, "Again", Kit.TopLeft, 16, -434, 220, 58, "Race again", 25, Tint.Lemon, () => game.Begin(false), true);
            kit.Button(p, "Home", Kit.TopLeft, 246, -434, 168, 58, "Change driver", 17, Tint.Cream, () => game.ToMenu());

            help = Dim("Help");
            p = kit.Panel(help, "Panel", Kit.Middle, 0, 0, 620, 560, Tint.Cream, 30).transform;
            kit.Label(p, "Title", Kit.TopLeft, 22, -16, 400, 34, "How to play", 28, Tint.Ink, TextAnchor.MiddleLeft, true);
            kit.Label(p, "Words", Kit.TopLeft, 24, -62, 566, 410, Help, 16, Tint.Ink, TextAnchor.UpperLeft);
            kit.Button(p, "Close", Kit.Bottom, 0, 18, 240, 54, "Got it", 25, Tint.Lemon, () => help.gameObject.SetActive(false), true);
            help.gameObject.SetActive(false);
        }

        private void BuildGraphics()
        {
            graphics = Dim("Graphics");
            var p = kit.Panel(graphics, "Panel", Kit.Middle, 0, 0, 600, 420, Tint.Cream, 30).transform;
            kit.Label(p, "Title", Kit.TopLeft, 22, -16, 400, 34, "Graphics", 28, Tint.Ink, TextAnchor.MiddleLeft, true);
            Image[] Row(string name, float y, string[] words, Action<int> pick)
            {
                const float left = 126, whole = 452, gap = 7;
                float wide = (whole - gap * (words.Length - 1)) / words.Length;
                kit.Label(p, name, Kit.TopLeft, 24, y, 100, 44, name, 17, Tint.Ink);
                return words.Select((w, i) => kit.Button(p, w, Kit.TopLeft, left + i * (wide + gap), y, wide, 44, w, 15, Tint.Cream, () => { pick(i); ShowGraphics(); })).ToArray();
            }
            var v = game.Visuals;
            qualityButtons = Row("Quality", -64, new[] { "Low", "Medium", "High", "Ultra" }, i => v.Pick((Quality)i));
            sharpButtons = Row("Sharpness", -118, new[] { "Auto", "75%", "100%" }, i => v.Pick((Sharpness)i));
            viewButtons = Row("See plants", -172, new[] { "Near", "Normal", "Far" }, i => v.Pick((Distance)i));
            var switches = new Action[] { v.SwitchGlow, v.SwitchShade, v.SwitchBlur, v.SwitchCounter };
            effectButtons = Row("Extras", -226, new[] { "Glow", "Soft shade", "Menu blur", "Frame rate" }, i => switches[i]());
            effectNote = kit.Label(p, "Note", Kit.TopLeft, 24, -280, 552, 44, "", 14, Tint.Ink, TextAnchor.MiddleCenter);
            kit.Button(p, "Close", Kit.Bottom, 0, 18, 240, 54, "Got it", 25, Tint.Lemon, () => graphics.gameObject.SetActive(false), true);
            graphics.gameObject.SetActive(false);
            ShowGraphics();
        }

        private void ShowGraphics()
        {
            var v = game.Visuals;
            void Mark(Image[] row, int picked) { for (int i = 0; i < row.Length; i++) row[i].color = i == picked ? Tint.Teal : Tint.Cream; }
            Mark(qualityButtons, (int)v.Level);
            Mark(sharpButtons, (int)v.Sharp);
            Mark(viewButtons, (int)v.View);
            bool[] on = { v.Glow && v.Level > Quality.Low, v.Shade && v.Rich, v.Blur && v.Rich, v.Counter };
            for (int i = 0; i < on.Length; i++) effectButtons[i].color = on[i] ? Tint.Teal : Tint.Cream;
            effectNote.text = v.Rich ? "Auto sharpness goes down by itself when the game cannot keep up."
                : v.Level == Quality.Medium ? "Soft shade and menu blur need High or Ultra." : "Glow needs Medium or better. Soft shade and menu blur need High or Ultra.";
        }

        /// <summary>Call every frame, to keep the frame rate counter going.</summary>
        public void Count()
        {
            counter.enabled = game.Visuals.Counter;
            if (counter.enabled && Time.frameCount % 20 == 0) counter.text = $"{game.Fps} frames a second at {game.Visuals.Scale * 100:0}%";
        }

        // ---- Showing it ----

        public void Show(Screens s)
        {
            menu.gameObject.SetActive(s == Screens.Menu);
            race.gameObject.SetActive(s == Screens.Race || s == Screens.Paused);
            paused.gameObject.SetActive(s == Screens.Paused);
            results.gameObject.SetActive(s == Screens.Results);
            help.gameObject.SetActive(false);
            graphics.gameObject.SetActive(false);
            if (s != Screens.Race) ShowGraphics();
            switch (s)
            {
                case Screens.Menu:
                    for (int i = 0; i < driverButtons.Length; i++) driverButtons[i].color = i == game.Driver ? Tint.Lemon : Tint.Cream;
                    for (int i = 0; i < levelButtons.Length; i++) levelButtons[i].color = i == (int)game.Level ? Tint.Teal : Tint.Cream;
                    motto.text = game.view.racers[game.Driver].motto;
                    sound.GetComponentInChildren<Text>().text = game.sounds.Muted ? "Sound off" : "Sound on";
                    best.text = game.Best > 0 ? $"Your best race: {Clock(game.Best)}" : "";
                    break;
                case Screens.Paused:
                    string playing = game.sounds.music.Title;
                    song.text = (playing == "" ? "" : $"Now playing: {playing}\n") + $"Drawing {game.Fps} frames a second at {game.Visuals.Scale * 100:0}% sharpness";
                    break;
            }
        }

        /// <summary>A new race: clears whatever was left from the last one.</summary>
        public void Clear()
        {
            racing.gameObject.SetActive(!game.Roaming);
            for (int i = 0; i < dots.Length; i++)
            {
                dots[i].gameObject.SetActive(i < game.Field.Count);
                if (i < game.Field.Count) dotFills[i].color = game.Field[i].colour;
            }
            shownPlace = shownItem = 0;
            shownCoins = -1;
            stray = callLeft = 0;
            shoutAge = 9;
            table = null;
            hintBox.alpha = callerBox.alpha = 0;
        }

        public void Call(string text, float seconds = 3.6f)
        {
            caller.text = text;
            callLeft = seconds;
        }

        public void Shout(string text, bool hold = false)
        {
            shout.text = text;
            shoutAge = 0;
            shoutTime = hold ? 2.6f : 1;
        }

        public void Verdict(int n)
        {
            verdict.text = n == 1 ? "You won!" : $"You came {n}{Th(n)}";
            rhyme.text = Caller.Say(n == 1 ? Caller.Win : n <= 3 ? Caller.Podium : Caller.Rest);
        }

        public void UsedItem() => hints.Used();

        private static float Pop(ref float left, float dt)
        {
            left = Mathf.Max(0, left - dt / 0.4f);
            return 1 + left * left * 0.7f;
        }

        private static void Fade(CanvasGroup g, bool on, float dt) => g.alpha = Mathf.MoveTowards(g.alpha, on ? 1 : 0, dt / 0.22f);

        /// <summary>Call every frame while a race is on or its results are up.</summary>
        public void Step(float dt, bool wrongWay)
        {
            if (game.Screen == Screens.Results) { Table(); return; }
            var me = game.Mine;
            callLeft -= dt;
            Fade(callerBox, callLeft > 0, dt);

            // Big words slam in, hold, then shrink away.
            shoutAge += dt;
            float f = shoutAge / shoutTime;
            shout.enabled = f < 1;
            if (f < 1)
            {
                float size = f < 0.18f ? Mathf.Lerp(2.4f, 0.94f, f / 0.18f) : f < 0.28f ? Mathf.Lerp(0.94f, 1, (f - 0.18f) / 0.1f) : f < 0.86f ? 1 : Mathf.Lerp(1, 0, (f - 0.86f) / 0.14f);
                shoutBox.localScale = Vector3.one * size;
                shoutBox.localRotation = Quaternion.Euler(0, 0, 2);
            }

            Places(me, dt);
            string say = me.Finished > 0 ? "" : hints.Say(game.Race, me, game.Controls.Touch, dt);
            if (say != "") hint.text = say;
            Fade(hintBox, say != "", dt);

            for (int i = 0; i < game.Race.Karts.Count; i++)
            {
                var k = game.Race.Karts[i];
                var size = ((RectTransform)dots[i].parent).rect.size;
                dots[i].anchoredPosition = new Vector2((float)(mapping.x + mapping.y * k.X) * size.x, -(float)(mapping.z + mapping.w * k.Z) * size.y);
            }
            wrong.enabled = wrongWay;
            // Far from the road in a race: offer the way back.
            stray = !game.Roaming && me.Finished == 0 && me.Spot.Off > 45 && game.Race.Time > 0 ? stray + dt : 0;
            back.gameObject.SetActive(stray > 2.5f);
            touch.gameObject.SetActive(game.Controls.Touch);
            stick.anchoredPosition = new Vector2((float)me.Steer * 68, 0);
            Rushing(me, dt);
        }

        private void Places(Kart me, float dt)
        {
            if (me.Place != shownPlace)
            {
                if (me.Place < shownPlace) placePop = 1;
                shownPlace = me.Place;
                place.text = me.Place.ToString();
                ordinal.text = Th(me.Place);
            }
            place.transform.localScale = Vector3.one * Pop(ref placePop, dt);
            lap.text = $"Lap {Mathf.Clamp(me.Lap, 1, game.Race.Laps)}/{game.Race.Laps}";
            time.text = Clock(me.Finished > 0 ? me.Finished : Math.Max(0, game.Race.Time));

            if (me.Coins != shownCoins)
            {
                if (me.Coins > shownCoins && shownCoins >= 0) coinPop = 1;
                shownCoins = me.Coins;
                coins.text = me.Coins.ToString();
                coins.color = me.Coins >= Items.CoinMax ? Tint.Lemon : Tint.Cream;
            }
            dropPicture.transform.localScale = Vector3.one * Pop(ref coinPop, dt);

            // The picture spins through the items before it settles on one.
            bool rolling = me.Roulette > 0;
            int now = rolling ? (int)(me.Roulette * 14) % Items.Count : (int)me.Item, key = now + (rolling ? 100 : 0) + 2;
            if (key != shownItem)
            {
                shownItem = key;
                item.enabled = now >= 0;
                if (now >= 0) item.texture = items[now];
                itemName.text = now >= 0 && !rolling ? Items.Names[now] : "";
                itemRing.color = now >= 0 ? Tint.Cream : new Color(0.75f, 0.75f, 0.85f);
                if (now >= 0 && !rolling) itemPop = 1;
            }
            item.transform.localScale = Vector3.one * Pop(ref itemPop, dt);
        }

        private void Rushing(Kart me, float dt)
        {
            float want = me.Finished > 0 ? 0 : me.Boost > 0 ? 1 : me.Speed > Tune.TopSpeed * 0.9 ? 0.22f : 0;
            var c = lines.color;
            c.a = Mathf.MoveTowards(c.a, want, dt / 0.2f);
            lines.color = c;
            lines.enabled = c.a > 0;
            if (c.a <= 0) return;
            var whole = ((RectTransform)transform).rect.size;
            lines.rectTransform.sizeDelta = whole * 1.25f;
            lines.transform.localRotation = Quaternion.Euler(0, 0, (int)(Look.Clock / 0.06f) % 2 * 2.4f);
        }

        private void Table()
        {
            string key = string.Join(",", game.Race.Order.Select(k => $"{k.Id}:{k.Finished > 0}"));
            if (key == table) return;
            table = key;
            for (int i = 0; i < rows.Count; i++)
            {
                bool used = i < game.Race.Order.Count;
                rows[i].gameObject.SetActive(used);
                if (!used) continue;
                var k = game.Race.Order[i];
                var r = game.Field[k.Id];
                rows[i].color = k.Id == 0 ? Tint.Lemon : Color.clear;
                rows[i].transform.Find("Colour").GetComponent<Image>().color = r.colour;
                rows[i].transform.Find("Name").GetComponent<Text>().text = r.title + (k.Bot ? "  <size=13>bot</size>" : "");
                rows[i].transform.Find("Time").GetComponent<Text>().text = k.Finished > 0 ? Clock(k.Finished) : "racing";
            }
        }
    }
}
