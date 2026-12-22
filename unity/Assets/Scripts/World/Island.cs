using System;
using UnityEngine;

namespace SplitRush
{
    /// <summary>The parts of the island that move by themselves: trampolines, windmill sails, the start arch and the boost pads.</summary>
    public sealed class Island : MonoBehaviour
    {
        public Transform[] boings = Array.Empty<Transform>(), sails = Array.Empty<Transform>(), balloons = Array.Empty<Transform>(), signs = Array.Empty<Transform>();
        public Material pads;
        private float[] squash, speed;
        private Vector3[] lift;
        private Quaternion[] rest, still;
        private Material moving;

        private void Awake()
        {
            squash = new float[boings.Length];
            speed = new float[boings.Length];
            lift = Array.ConvertAll(balloons, b => b.localPosition);
            still = Array.ConvertAll(balloons, b => b.localRotation);
            rest = Array.ConvertAll(sails, s => s.localRotation);
            // Scroll a copy, so the saved material stays as it is.
            foreach (var r in GetComponentsInChildren<MeshRenderer>())
            {
                if (r.sharedMaterial != pads) continue;
                if (!moving) moving = new Material(pads);
                r.sharedMaterial = moving;
            }
        }

        /// <summary>The name on the start arch. The menu hides it, because the logo is already there.</summary>
        public void ShowSigns(bool on)
        {
            foreach (var s in signs) if (s.gameObject.activeSelf != on) s.gameObject.SetActive(on);
        }

        private void OnDestroy() => Destroy(moving);

        /// <summary>Squash the trampoline nearest to a point.</summary>
        public void Boing(Vector3 at)
        {
            int best = -1;
            for (int i = 0; i < boings.Length; i++)
                if (best < 0 || (boings[i].position - at).sqrMagnitude < (boings[best].position - at).sqrMagnitude) best = i;
            if (best >= 0) speed[best] = -7;
        }

        private void Update()
        {
            float t = Look.Clock, dt = Mathf.Min(Time.deltaTime, 0.05f);
            if (moving) moving.SetTextureOffset("_BaseMap", new Vector2(0, -t * 1.6f % 1));
            for (int i = 0; i < balloons.Length; i++)
            {
                balloons[i].localPosition = lift[i] + Vector3.up * (Mathf.Sin(t * 1.7f + i) * 0.12f);
                balloons[i].localRotation = still[i] * Flip.XYZ(0, 0, Mathf.Sin(t * 1.2f + i * 2) * 0.05f);
            }
            for (int i = 0; i < sails.Length; i++) sails[i].localRotation = rest[i] * Flip.XYZ(0, 0, t * (0.5f + i % 3 * 0.12f));
            for (int i = 0; i < boings.Length; i++)
            {
                speed[i] += (-squash[i] * 260 - speed[i] * 7) * dt;
                squash[i] = Mathf.Clamp(squash[i] + speed[i] * dt, -0.5f, 0.5f);
                float q = squash[i] + Mathf.Sin(t * 3 - boings[i].position.x) * 0.03f;
                boings[i].localScale = new Vector3(1 - q * 0.4f, 1 + q, 1 - q * 0.4f);
            }
        }
    }
}
