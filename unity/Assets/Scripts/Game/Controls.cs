using System;
using UnityEngine;
using Input = UnityEngine.Input;

namespace SplitRush
{
    /// <summary>Merges keyboard, gamepad and touch into one set of controls.</summary>
    public sealed class Controls
    {
        private static readonly KeyCode[] Gas = { KeyCode.W, KeyCode.UpArrow, KeyCode.JoystickButton0, KeyCode.JoystickButton7 };
        private static readonly KeyCode[] Brake = { KeyCode.S, KeyCode.DownArrow, KeyCode.JoystickButton1, KeyCode.JoystickButton6 };
        private static readonly KeyCode[] Left = { KeyCode.A, KeyCode.LeftArrow }, Right = { KeyCode.D, KeyCode.RightArrow };
        private static readonly KeyCode[] Drift = { KeyCode.Space, KeyCode.LeftShift, KeyCode.JoystickButton5 };
        private static readonly KeyCode[] Item = { KeyCode.E, KeyCode.X, KeyCode.F, KeyCode.Z, KeyCode.JoystickButton2, KeyCode.JoystickButton4 };
        private static readonly KeyCode[] Throw = { KeyCode.F, KeyCode.Z }, Look = { KeyCode.Q, KeyCode.C, KeyCode.JoystickButton3 };

        /// <summary>Set once someone plays by touch. The gas is then held for them.</summary>
        public bool Touch { get; private set; }
        /// <summary>Held by the buttons on a touch screen.</summary>
        public bool TouchDrift, TouchItem;
        private int finger = -1;
        private float from, stick;

        private static bool Held(KeyCode[] keys) => Array.Exists(keys, Input.GetKey);

        public static bool Pressed(params KeyCode[] keys) => Array.Exists(keys, Input.GetKeyDown);

        public Sim.Input Read(bool started)
        {
            Fingers();
            float steer = (Held(Right) ? 1 : 0) - (Held(Left) ? 1 : 0), axis = Input.GetAxisRaw("Horizontal");
            // Keys also show up on this axis, but always as a full press.
            if (steer == 0 && Mathf.Abs(axis) > 0.14f && Mathf.Abs(axis) < 0.999f) steer = Mathf.Sign(axis) * Mathf.Pow((Mathf.Abs(axis) - 0.14f) / 0.86f, 1.3f);
            if (stick != 0) steer = stick;
            bool brake = Held(Brake), gas = Held(Gas) || (Touch && !brake && (started || TouchDrift));
            return new Sim.Input
            {
                Steer = steer, Throttle = gas ? 1 : 0, Brake = brake ? 1 : 0, Drift = Held(Drift) || (TouchDrift && started),
                Item = Held(Item) || TouchItem, Flip = Held(Throw), Look = Held(Look),
            };
        }

        /// <summary>A thumb anywhere on the left half of the screen steers, from wherever it landed.</summary>
        private void Fingers()
        {
            bool found = false;
            for (int i = 0; i < Input.touchCount; i++)
            {
                var t = Input.GetTouch(i);
                Touch = true;
                if (t.phase == TouchPhase.Began && finger < 0 && t.position.x < Screen.width * 0.5f) { finger = t.fingerId; from = t.position.x; }
                if (t.fingerId != finger || t.phase == TouchPhase.Ended || t.phase == TouchPhase.Canceled) continue;
                found = true;
                float v = Mathf.Clamp((t.position.x - from) / (Screen.height * 0.13f), -1, 1);
                // A small dead zone, then a gentle curve for fine corrections.
                stick = Mathf.Sign(v) * Mathf.Pow(Mathf.Max(0, Mathf.Abs(v) - 0.08f) / 0.92f, 1.25f);
            }
            if (found) return;
            finger = -1;
            stick = 0;
        }
    }
}
