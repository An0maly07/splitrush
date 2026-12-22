using SplitRush.Sim;
using UnityEngine;

namespace SplitRush
{
    public enum Shot { Race, Back, Garage, Finish, Intro }

    /// <summary>Follows the player's kart, and films the menu, the grid and the finish.</summary>
    public sealed class ChaseCamera
    {
        /// <summary>How hard the picture shakes, and a short push on the width of the view.</summary>
        public float Shake, Kick;

        private readonly Camera cam;
        private readonly Track track;
        private float yaw, reach, height;
        private bool ready;

        public ChaseCamera(Camera cam, Track track) { this.cam = cam; this.track = track; }

        /// <summary>Jump straight to the next view instead of gliding there.</summary>
        public void Cut() => ready = false;

        /// <summary>Aims at the player's kart. Works in the race's own axes, and flips only at the very end.</summary>
        public void Aim(Kart k, KartView view, float dt, Shot shot, Race race)
        {
            float time = Look.Clock, aspect = cam.aspect, fov = 66, tall = aspect < 0.8f ? 1.35f : 1;
            bool wide = aspect > 1.25f;
            Shake = Mathf.Max(0, Shake - dt * 1.3f);
            Kick = Mathf.Lerp(Kick, 0, Flip.Damp(3, dt));
            Vector3 p = Flip.Point(view.Position), want, look;
            static Vector3 Way(float a) => new Vector3(Mathf.Sin(a), 0, Mathf.Cos(a));

            if (shot == Shot.Garage)
            {
                float a = view.Heading - 0.55f + Mathf.Sin(time * 0.35f) * 0.12f;
                want = p + Way(a) * (wide ? 6.4f : 11) + Vector3.up * 2.1f;
                // Slide the kart towards the free side of the screen.
                float side = wide ? 1.75f : 0;
                look = p + new Vector3(-Mathf.Cos(a) * side, wide ? 1.25f : -0.9f, Mathf.Sin(a) * side);
                fov = 46;
            }
            else if (shot == Shot.Finish)
            {
                float a = view.Heading + 2.6f + time * 0.22f, side = wide ? 1.9f : 0;
                want = p + Way(a) * 6.5f + Vector3.up * 2.4f;
                // Leave the right side of a wide screen free for the results.
                look = p + new Vector3(Mathf.Cos(a) * side, 1.3f, -Mathf.Sin(a) * side);
                fov = 56;
            }
            else if (shot == Shot.Intro)
            {
                float e = Flip.Smooth(0, 1.5f, (float)race.Time + 3.6f), a = view.Heading + Mathf.Lerp(0.9f, Mathf.PI, e);
                want = p + Way(a) * Mathf.Lerp(17, 7.8f, e) + Vector3.up * Mathf.Lerp(8, 4.1f, e);
                look = p + Way(view.Heading) * (14 * e) + Vector3.up * 1.3f;
                fov = Mathf.Lerp(66, 57, e);
                yaw = view.Heading;
                ready = false;
            }
            else
            {
                // The camera follows where the kart is going a beat late, so the kart visibly turns and slides on screen.
                if (!ready) yaw = (float)k.Dir;
                yaw += (float)M.AngDiff(k.Dir - k.Slide * 0.12, yaw) * Flip.Damp(4.6f, dt);
                float a = yaw + (shot == Shot.Back ? Mathf.PI : 0), fast = Mathf.Clamp((float)(k.Speed / Tune.TopSpeed), 0, 1.3f);
                // Under a boost the kart pulls away from the camera, which then catches up.
                reach = Mathf.Lerp(reach, (k.Boost > 0 ? 1.5f : 0) + (k.Glide ? 2.6f : 0), Flip.Damp(k.Boost > 0 ? 5 : 2.2f, dt));
                want = p - Way(a) * ((7.8f + fast * 0.5f + reach) * tall) + Vector3.up * ((4.1f + reach * 0.3f) * tall);
                // Aim past the kart: horizon a third of the way down, kart a third of the way up.
                look = p + Way(a) * 14;
                look.y = (ready ? Mathf.Lerp(height - 4.1f * tall, p.y, 0.5f) : p.y) + 1.25f;
                // The view widens with speed, so the ground rushes past.
                fov = 57 + fast * fast * 11 + (k.Boost > 0 ? 8 : 0) + Kick * 4;
            }

            height = ready && shot == Shot.Race ? Mathf.Lerp(height, want.y, Flip.Damp(k.Grounded ? 10 : 5.5f, dt)) : want.y;
            if (shot == Shot.Race) ready = true;
            height = Mathf.Max(height, (float)track.Locate(want.x, want.z, k.Spot.Hint, height).Y + 1.2f);
            float s = (Shake * Shake * 0.9f + Shake * 0.12f) * 0.4f;
            var at = new Vector3(want.x + Mathf.Sin(time * 71) * s, height + Mathf.Sin(time * 83) * s, want.z);
            cam.transform.position = Flip.Point(at);
            cam.transform.LookAt(Flip.Point(look));
            if (aspect < 0.8f && shot == Shot.Race) fov += 8;
            cam.fieldOfView = shot == Shot.Race ? Mathf.Lerp(cam.fieldOfView, fov, Flip.Damp(7, dt)) : fov;
        }
    }
}
