using SplitRush.Sim;
using UnityEngine;
using UnityEngine.Rendering;

namespace SplitRush
{
    /// <summary>Poses one racer from the state of its kart: springs, wheels, the driver's antics, and the puffs it leaves behind.</summary>
    public sealed class KartView
    {
        public readonly RacerRig Rig;
        /// <summary>Never hides a kart that is in the way of the player's own. For test pictures.</summary>
        public static bool Filming;
        /// <summary>Whether fur is drawn strand by strand up close.</summary>
        public static bool Rich = true;
        /// <summary>How flat the kart is squashed. Kick the speed to make it jiggle.</summary>
        public float SquashSpeed, HeaveSpeed;
        /// <summary>Seconds left of the hat flying off, an arm throwing, and cheering.</summary>
        public float HatTime, ThrowTime, Cheer;
        /// <summary>1 as a trick spin starts, falling to 0.</summary>
        public float Trick;
        /// <summary>Which way the kart faces, in the race's own angles.</summary>
        public float Heading { get; private set; }
        public Vector3 Position => root.position;

        private readonly Track track;
        private readonly Puffs puffs;
        private readonly Transform root, shadow, bubble;
        private readonly Vector3 driverRest;
        private readonly Renderer[] parts;
        private readonly Matrix4x4[] coats = new Matrix4x4[RacerRig.Coats];
        private bool casts = true;
        private static readonly int LayersId = Shader.PropertyToID("_Layers");
        private MaterialPropertyBlock layers;
        private float squash, heave, droop, droopSpeed, stretch, stretchSpeed, roll, bank, camber, pitch, balloonOut, neckLean, neckLength = 1, wheelTurn;

        public KartView(RacerRig prefab, Transform parent, Track track, Puffs puffs, Mesh disc, Mesh ball, Material shadowMaterial, Material bubbleMaterial)
        {
            this.track = track;
            this.puffs = puffs;
            Rig = Object.Instantiate(prefab, parent);
            root = Rig.transform;
            driverRest = Rig.driver.localPosition;
            shadow = Piece("Shadow", disc, shadowMaterial, parent);
            bubble = Piece("Bubble", ball, bubbleMaterial, parent);
            bubble.localScale = Vector3.one * 4.1f;
            Rig.balloon.SetParent(parent, false);
            // The shapes under the fur are only there for their shadows.
            parts = System.Array.FindAll(Rig.GetComponentsInChildren<Renderer>(true), r => r.shadowCastingMode != ShadowCastingMode.Off);
        }

        private static Transform Piece(string name, Mesh mesh, Material material, Transform parent)
        {
            var o = new GameObject(name, typeof(MeshFilter), typeof(MeshRenderer));
            o.transform.SetParent(parent, false);
            o.GetComponent<MeshFilter>().sharedMesh = mesh;
            var r = o.GetComponent<MeshRenderer>();
            r.sharedMaterial = material;
            r.shadowCastingMode = ShadowCastingMode.Off;
            return o.transform;
        }

        public void Remove()
        {
            foreach (var t in new[] { root, shadow, bubble, Rig.balloon }) Object.Destroy(t.gameObject);
        }

        /// <summary>Moves a value towards a goal like a weight on a spring, overshooting a little.</summary>
        private static void Spring(ref float x, ref float v, float goal, float stiff, float drag, float dt)
        {
            v += ((goal - x) * stiff - v * drag) * dt;
            x += v * dt;
        }

        /// <summary>Alpha blends between the last two steps of the race.</summary>
        public void Pose(Kart k, Race race, float alpha, float dt, Vector3 eye)
        {
            float time = Look.Clock, id = k.Id, speed = (float)k.Speed, steer = (float)k.Steer, slide = (float)k.Slide, boost = (float)k.Boost;
            double x = M.Lerp(k.Px, k.X, alpha), y = M.Lerp(k.Py, k.Y, alpha), z = M.Lerp(k.Pz, k.Z, alpha);
            Heading = (float)(k.Pyaw + M.AngDiff(k.Yaw, k.Pyaw) * alpha);
            // The inside wheels lift as a drift begins, with the kart balanced on the outer pair.
            bank = Mathf.Lerp(bank, (float)(k.Drift * k.Swing), Flip.Damp(14, dt));
            root.position = Flip.Point(x, y + Mathf.Abs(Mathf.Sin(bank * 0.1f)) * 0.98f, z);
            float left = (float)k.Spin / 1.15f, spinning = k.Spin > 0 ? (1 - (1 - left) * (1 - left)) * Mathf.PI * 4 : 0;
            Trick = Mathf.Max(0, Trick - dt * 1.7f);
            float trick = Trick > 0 ? (1 - Trick) * Mathf.PI * 2 : 0;

            // Feel the slope under the kart, so it lies flat on hillsides.
            double sin = System.Math.Sin(Heading), cos = System.Math.Cos(Heading);
            float nose = 0, side = 0;
            if (y - k.Spot.Y < 9 && k.Spot.Surface != Surface.Void)
            {
                double Under(double a, double b) => track.Locate(x + a, z + b, k.Spot.Hint, k.Y).Y;
                nose = Mathf.Atan2((float)(Under(sin, cos) - Under(-sin, -cos)), 2);
                side = Mathf.Atan2((float)(Under(cos, -sin) - Under(-cos, sin)), 2);
            }
            camber = Mathf.Lerp(camber, k.Grounded ? Mathf.Clamp(side, -0.6f, 0.6f) : 0, Flip.Damp(14, dt));
            float v = Mathf.Max(6, Mathf.Abs(speed));
            pitch = Mathf.Lerp(pitch, Mathf.Clamp(-Mathf.Atan2((float)k.Vy, v) * (k.Grounded ? 1 : 0.5f), -0.5f, 0.5f), Flip.Damp(k.Grounded ? 18 : 7, dt));
            root.rotation = Flip.YXZ(pitch, Heading - slide + spinning + trick, camber - bank * 0.1f);

            Body(k, time, dt, speed, steer);
            Wheels(k, time, dt, speed, steer, slide, v);
            Driver(k, race, time, dt, steer, boost);
            Extras(k, time, dt, x, y, z, nose);

            // Skip karts that would fill the lens.
            float lens = Vector3.Distance(eye, root.position);
            bool seen = Filming || lens > 2.6f && !Blocks(eye, lens);
            root.gameObject.SetActive(seen);
            if (seen) Fur(lens);
            Trails(k, time, x, y, z, Heading - slide, dt);
        }

        /// <summary>Springy body: long and thin while flying, flat and wide on impact, with overshoot.</summary>
        private void Body(Kart k, float time, float dt, float speed, float steer)
        {
            Spring(ref squash, ref SquashSpeed, k.Grounded ? 0 : Mathf.Clamp((float)k.Vy * 0.022f, -0.12f, 0.26f), 170, 8.5f, dt);
            squash = Mathf.Clamp(squash, -0.42f, 0.45f);
            Spring(ref stretch, ref stretchSpeed, k.Boost > 0 ? 0.24f : 0, 120, 9, dt);
            Spring(ref heave, ref HeaveSpeed, k.Grounded ? 0 : 0.12f, 210, 10, dt);
            heave = Mathf.Clamp(heave, -0.24f, 0.4f);
            Spring(ref droop, ref droopSpeed, k.Grounded ? 0 : 1, 150, 9, dt);
            droop = Mathf.Clamp(droop, -0.35f, 1.5f);
            float idle = Mathf.Abs(speed) < 1 ? Mathf.Sin(time * 19 + k.Id) * 0.014f : Mathf.Sin(time * 34 + k.Id) * 0.006f;
            float q = squash + idle, thin = 1 / Mathf.Sqrt(Mathf.Max(0.5f, 1 + q));
            Rig.body.localScale = new Vector3(thin * (1 - stretch * 0.35f), 1 + q, thin * (1 + stretch));
            roll = Mathf.Lerp(roll, steer * 0.13f + k.Drift * 0.07f, Flip.Damp(9, dt));
            // The back end drops and the nose lifts under a boost, like a startled cat.
            Rig.body.localRotation = Flip.XYZ(-stretch * 0.5f, 0, -roll);
            Rig.body.localPosition = Vector3.up * heave;
        }

        private void Wheels(Kart k, float time, float dt, float speed, float steer, float slide, float v)
        {
            wheelTurn = (wheelTurn + speed / 0.47f * dt) % (Mathf.PI * 2);
            foreach (var w in Rig.wheels)
            {
                var at = w.pivot.localPosition;
                float side = -Mathf.Sign(at.x);
                // Wheels dangle and splay out in the air, then tuck back on landing.
                float splay = side * droop * 0.42f + (k.Grounded ? side * Mathf.Max(0, -squash) * 0.9f : 0);
                w.pivot.localRotation = Flip.XYZ(0, w.front ? -steer * 0.46f + slide * 0.7f : 0, splay);
                at.y = 0.44f - droop * 0.26f + Mathf.Sin(time * 23 + (w.front ? 0 : 2) + side) * 0.012f * Mathf.Min(1, v / 20);
                w.pivot.localPosition = at;
                w.spin.localRotation = Flip.XYZ(wheelTurn, 0, 0);
                float wobble = 1 + Mathf.Sin(time * 30) * 0.04f * Mathf.Min(1, v / 25), size = w.front ? 0.92f : 1.05f, oval = 1 + Mathf.Clamp(-squash * 0.5f, -0.1f, 0.2f);
                w.pivot.localScale = new Vector3(size * wobble * (1 + Mathf.Abs(steer) * 0.12f), size / oval, size * oval * (1 + stretch * 0.5f));
            }
        }

        private void Driver(Kart k, Race race, float time, float dt, float steer, float boost)
        {
            Cheer = Mathf.Max(0, Cheer - dt);
            ThrowTime = Mathf.Max(0, ThrowTime - dt);
            bool happy = Cheer > 0, boosting = boost > 0, spinning = k.Spin > 0, flying = (k.Glide || k.Trick) && !k.Grounded;
            float jig = happy ? Mathf.Abs(Mathf.Sin(time * 9)) : 0;
            var d = Rig.driver;
            d.localPosition = new Vector3(driverRest.x, 0.62f + jig * 0.4f + heave * 0.8f + Mathf.Max(0, squash) * 0.35f, driverRest.z);
            d.localScale = new Vector3(1 - squash * 0.2f, 1 + squash * 0.45f, 1 - squash * 0.2f);
            d.localRotation = Flip.XYZ(boosting ? 0.16f : 0, happy ? Mathf.Sin(time * 4.5f) * 0.5f : 0, steer * 0.1f + k.Drift * 0.14f + bank * 0.16f);

            bool sulk = race.Time > 0 && k.Finished > 0 && k.Place > 4 && !happy;
            for (int i = 0; i < Rig.heads.Length; i++)
            {
                // Two drivers in one kart argue their way round every bend.
                float argue = Rig.heads.Length > 1 && k.Drift != 0 ? Mathf.Sin(time * 16) * 0.35f * (i > 0 ? 1 : -1) : 0;
                Rig.heads[i].localRotation = Flip.XYZ(
                    (boosting ? -0.18f : 0) + Mathf.Sin(time * 6 + i * 2 + k.Id) * 0.035f + (sulk ? 0.4f : 0) + (k.Sticky > 0 ? Mathf.Sin(time * 30) * 0.08f : 0),
                    k.Look ? 2.4f : -steer * 0.35f - k.Drift * 0.25f + argue,
                    Mathf.Sin(time * 4.3f + i + k.Id) * 0.05f + (spinning ? Mathf.Sin(time * 25) * 0.25f : 0) + roll * 0.5f);
            }
            for (int i = 0; i < Rig.arms.Length; i++)
            {
                float up = happy ? -1.9f - Mathf.Sin(time * 14 + i) * 0.4f : i == 0 && ThrowTime > 0 ? -2.2f * (ThrowTime / 0.4f) : spinning ? -1.6f : flying ? -2 + Mathf.Sin(time * 18 + i) * 0.25f : 0;
                Rig.arms[i].localRotation = Flip.XYZ(up, 0, (i > 0 ? -1 : 1) * steer * -0.18f);
            }
            if (Rig.neck)
            {
                neckLean = Mathf.Lerp(neckLean, boosting ? 0.75f : 0, Flip.Damp(9, dt));
                neckLength = Mathf.Lerp(neckLength, boosting ? 1.35f : 1, Flip.Damp(9, dt));
                Rig.neck.localRotation = Flip.XYZ(neckLean, 0, 0);
                Rig.neck.localScale = new Vector3(1, neckLength, 1);
            }
            if (Rig.hat)
            {
                HatTime = Mathf.Max(0, HatTime - dt);
                float f = HatTime / 1.1f;
                var at = Rig.hat.localPosition;
                at.y = 0.56f + Mathf.Sin(f * Mathf.PI) * 2.2f;
                Rig.hat.localPosition = at;
                Rig.hat.localRotation = Flip.XYZ(-0.12f, 0, 0.16f + f * Mathf.PI * 4);
            }
        }

        /// <summary>The soft shadow, the shield, and the balloon that carries the kart across the canyon.</summary>
        private void Extras(Kart k, float time, float dt, double x, double y, double z, float nose)
        {
            float high = Mathf.Max(0, (float)(y - k.Spot.Y));
            shadow.position = Flip.Point(x, k.Spot.Y + 0.09, z);
            shadow.rotation = Flip.YXZ(-Mathf.PI / 2 - Mathf.Clamp(nose, -0.7f, 0.7f), Heading, 0);
            shadow.localScale = Vector3.one * Mathf.Clamp(1.1f - high * 0.08f, 0.5f, 1.1f);
            shadow.gameObject.SetActive(k.Spot.Surface != Surface.Void);

            balloonOut = Mathf.Clamp01(balloonOut + (k.Glide ? dt * 3.2f : -dt * 4));
            var b = Rig.balloon;
            b.gameObject.SetActive(balloonOut > 0);
            if (balloonOut > 0)
            {
                float p = balloonOut - 1, over = 1 + 1.7f * p * p * p + 0.7f * p * p;
                b.position = Flip.Point(x, y, z);
                b.rotation = Flip.XYZ(Mathf.Sin(time * 2.6f) * 0.07f - 0.12f, Heading, Mathf.Sin(time * 2.1f) * 0.1f);
                b.localScale = new Vector3(over, k.Glide ? over : over * 1.2f, over);
            }
            bubble.gameObject.SetActive(k.Shield > 0 && (k.Shield > 1.5 || Mathf.Sin(time * 22) > 0));
            bubble.position = Flip.Point(x, y + 1.15, z);
        }

        /// <summary>Draws the fur, thinner further away, and drops the shadows of far karts.</summary>
        private void Fur(float lens)
        {
            // On low quality fur is a single smooth coat.
            int count = !Rich ? 1 : lens < 13 ? RacerRig.Coats : lens < 26 ? RacerRig.Coats / 2 : lens < 60 ? 3 : 1;
            layers ??= new MaterialPropertyBlock();
            layers.SetFloat(LayersId, count);
            foreach (var f in Rig.furs)
            {
                var at = f.at.localToWorldMatrix;
                for (int i = 0; i < count; i++) coats[i] = at;
                var how = new RenderParams(f.material) { matProps = layers, worldBounds = new Bounds(root.position, Vector3.one * 8), shadowCastingMode = ShadowCastingMode.Off, receiveShadows = true };
                Graphics.RenderMeshInstanced(how, f.mesh, 0, coats, count);
            }
            if (casts == lens < 45) return;
            casts = !casts;
            foreach (var p in parts)
                if (p.shadowCastingMode == ShadowCastingMode.ShadowsOnly) p.enabled = casts;
                else p.shadowCastingMode = casts ? ShadowCastingMode.On : ShadowCastingMode.Off;
        }

        /// <summary>Is this kart between the lens and the player's kart?</summary>
        private bool Blocks(Vector3 eye, float lens)
        {
            Vector3 mine = Look.Player - eye, way = root.position - eye;
            float far = mine.magnitude;
            if (lens > far * 0.8f || far < 0.1f) return false;
            float dot = (way.x * mine.x + way.z * mine.z) / (far * Mathf.Max(0.1f, lens));
            return dot > 0 && lens * Mathf.Sqrt(Mathf.Max(0, 1 - dot * dot)) < 1.7f;
        }

        private void Trails(Kart k, float time, double x, double y, double z, float yaw, float dt)
        {
            float fx = Mathf.Sin(yaw), fz = Mathf.Cos(yaw), speed = (float)k.Speed;
            var along = Flip.Point(System.Math.Sin(k.Dir) * speed, 0, System.Math.Cos(k.Dir) * speed);
            bool Often(float perSecond) => Random.value < perSecond * dt;
            Vector3 At(float side, float behind, float up) => Flip.Point(x - fx * behind - fz * side, y + up, z - fz * behind + fx * side);
            static float R(float n) => (Random.value - 0.5f) * n;

            // Glows ride along with the kart, sparks and smoke are left behind.
            if (k.Drift != 0 && k.Grounded)
            {
                foreach (int side in Sides)
                {
                    if (k.Tier > 0 && Often(50)) puffs.Emit(At(side, 1.15f, 0.3f), along, Random.value < 0.4f ? Tint.Cream : Tint.Spark[k.Tier], 0.75f + k.Tier * 0.18f + Random.value * 0.4f, 0.1f);
                    if (k.Tier > 0 && Often(40 + k.Tier * 14)) puffs.Emit(At(side, 1.15f, 0.25f), along * 0.72f + new Vector3(R(7), 2 + Random.value * 5, R(7)), Tint.Spark[k.Tier], 0.5f + k.Tier * 0.12f, 0.32f, 16, 0, true);
                }
                // A thick plume off the outside back wheel as the kart whips round.
                if (k.DriftAge < 0.5f && Often(45)) puffs.Emit(At(-k.Drift, 1.3f, 0.35f), along * 0.25f + new Vector3(R(3), 1 + Random.value * 1.5f, R(3)), Random.value < 0.5f ? Tint.Smoke : Tint.SmokeDark, 0.9f, 0.55f, 0, 1.6f);
                else if (Often(9)) puffs.Emit(At(-k.Drift, 1.3f, 0.25f), along * 0.2f + Vector3.up, Tint.SmokeDark, 0.6f, 0.4f, 0, 1);
            }
            if (k.Boost > 0)
            {
                foreach (int side in Sides)
                    if (Often(55)) puffs.Emit(At(side * 0.35f, 1.75f, 0.75f), along * 0.86f + new Vector3(R(2), 0.6f + R(1.5f), R(2)), Flames[Random.Range(0, 3)], 0.75f + Random.value * 0.35f, 0.17f);
                if (Often(30)) puffs.Emit(At(R(1), 2.2f, 0.6f), along * 0.4f + Vector3.up, Tint.Tangerine, 0.45f, 0.35f, 0, 0, true);
            }
            if (k.Grounded && k.Spot.Surface == Surface.Water && Mathf.Abs(speed) > 5)
            {
                // Two fans of spray and a foamy wake.
                foreach (int side in Sides)
                    if (Often(45)) puffs.Emit(At(side * 1.1f, 0.6f, 0.3f), along * 0.45f + Flip.Point(-fz * side * 5, 3 + Random.value * 3.5f, fx * side * 5), Random.value < 0.5f ? Tint.Foam : Tint.Water, 0.7f, 0.55f, 13, 0.5f);
            }
            else if (k.Grounded && k.Spot.Surface != Surface.Road && Mathf.Abs(speed) > 6 && Often(26))
                puffs.Emit(At(Random.value < 0.5f ? -1 : 1, 1, 0.2f), Vector3.up * 2, k.Spot.Surface == Surface.Trail ? Tint.Dust : Tint.GreenLight, 0.6f, 0.5f, 5, 0.6f);
            if (k.Sticky > 0 && Often(20)) puffs.Emit(At(0, 0, 0.5f), new Vector3(R(4), 3, R(4)), Tint.Goo, 0.5f, 0.6f, 9);
            if (k.Spin > 0 && Often(16)) puffs.Emit(Flip.Point(x + Mathf.Cos(time * 9) * 1.1f, y + 2.7f, z + Mathf.Sin(time * 9) * 1.1f), Vector3.up * 0.4f, Tint.Lemon, 0.7f, 0.4f, 0, 0, true);
            if (k.Slip > 0.35 && Often(24)) puffs.Emit(At(R(3), -1.5f, 0.6f + Random.value * 1.4f), Flip.Point(-fx * 12, 0, -fz * 12), Tint.Cream, 0.35f, 0.3f);
        }

        private static readonly int[] Sides = { -1, 1 };
        private static readonly Color[] Flames = { Tint.Tangerine, Tint.Lemon, Tint.Cream };
    }
}
