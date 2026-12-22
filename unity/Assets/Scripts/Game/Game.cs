using System.Collections.Generic;
using System.Linq;
using SplitRush.Sim;
using UnityEngine;

namespace SplitRush
{
    public enum Screens { Menu, Race, Paused, Results }

    /// <summary>Runs the show: menus, the race clock, and passing what happens on to the view, the sound and the screen.</summary>
    public sealed class Game : MonoBehaviour
    {
        private const int Me = 0;

        public RaceView view;
        public Hud hud;
        public Sounds sounds;

        public Screens Screen { get; private set; }
        public Race Race { get; private set; }
        public Track Track { get; private set; }
        public Kart Mine => Race.Karts[Me];
        public IReadOnlyList<RacerRig> Field { get; private set; }
        public int Driver { get; private set; }
        /// <summary>50, 100, 150 or 200.</summary>
        public int Power { get; private set; } = 150;
        /// <summary>Driving around freely instead of racing.</summary>
        public bool Roaming { get; private set; }
        /// <summary>Smoothed frames a second.</summary>
        public int Fps => Mathf.RoundToInt(1 / frame);
        public Visuals Visuals { get; private set; }
        public Controls Controls { get; } = new Controls();

        /// <summary>The player's fastest race at this horsepower in seconds, or zero.</summary>
        public float Best { get => PlayerPrefs.GetFloat("best" + Power); private set => PlayerPrefs.SetFloat("best" + Power, value); }

        private readonly Sim.Input[] inputs = new Sim.Input[1];
        private float ahead, frame = 1 / 60f, finishing, wrong, slow;

        private void Start()
        {
            Application.targetFrameRate = -1;
            Track = new Track(SpringHollow.Def);
            Driver = Mathf.Clamp(PlayerPrefs.GetInt("driver"), 0, 3);
            int power = PlayerPrefs.GetInt("power", 150);
            if (System.Array.IndexOf(Tune.Powers, power) >= 0) Power = power;
            view.Open(Track);
            Visuals = new Visuals(view.cam, view.effects);
            hud.Open(this);
            ToMenu();
        }

        // ---- Screens ----

        private void Show(Screens s)
        {
            Screen = s;
            hud.Show(s);
        }

        private void SetRace(int bots, bool roam)
        {
            Roaming = roam;
            var mine = view.racers[Driver];
            Field = new[] { mine }.Concat(view.racers.Where(r => r != mine).Take(bots)).ToArray();
            Race = new Race(Track, new RaceOptions { Seed = Random.Range(0, int.MaxValue), Bots = bots, Power = Power, Roam = roam });
            view.Seat(Field);
            hud.Clear();
            ahead = 0;
        }

        public void ToMenu()
        {
            Time.timeScale = 1;
            SetRace(0, false);
            Mine.Put(Track, 28, 0);
            view.Cheer(Me, 1.2f);
            sounds.Hush(false);
            sounds.PlayMusic(Mood.Menu);
            Show(Screens.Menu);
        }

        public void Begin(bool roam)
        {
            Time.timeScale = 1;
            SetRace(roam ? 0 : 7, roam);
            finishing = wrong = 0;
            sounds.Hush(false);
            sounds.PlayMusic(roam ? Mood.Explore : Mood.Race);
            hud.Call(roam ? "No race, no rush, no finishing line. Go where you like and take your time!" : Caller.Say(Caller.Start), 4);
            Show(Screens.Race);
        }

        public void Pause(bool on)
        {
            Time.timeScale = on ? 0 : 1;
            sounds.Hush(on);
            Show(on ? Screens.Paused : Screens.Race);
        }

        public void PickDriver(int i)
        {
            Driver = i;
            PlayerPrefs.SetInt("driver", i);
            ToMenu();
            sounds.Speak(Field[Me].character, "happy");
        }

        public void PickPower(int power)
        {
            Power = power;
            PlayerPrefs.SetInt("power", power);
            Show(Screens.Menu);
        }

        private void OnApplicationFocus(bool on)
        {
            if (!on && Race != null && Screen == Screens.Race && Mine.Finished == 0 && !Application.isEditor) Pause(true);
        }

        private void Keys()
        {
            if (Controls.Pressed(KeyCode.M)) sounds.Mute(!sounds.Muted);
            if (hud.Covered)
            {
                if (Controls.Pressed(KeyCode.P, KeyCode.Escape, KeyCode.JoystickButton9))
            {
                if (Screen == Screens.Race && Mine.Finished == 0) Pause(true);
                else if (Screen == Screens.Paused) Pause(false);
            }
            if (Controls.Pressed(KeyCode.R) && Screen == Screens.Race && Race.Time > 0) Race.Respawn(Mine);
            if (Controls.Pressed(KeyCode.Return, KeyCode.Escape, KeyCode.JoystickButton0, KeyCode.JoystickButton9)) hud.Uncover();
                return;
            }
            if (Controls.Pressed(KeyCode.Return, KeyCode.JoystickButton0) && (Screen == Screens.Menu || Screen == Screens.Results)) Begin(false);
        }

        // ---- Every frame ----

        private void Update()
        {
            Keys();
            float dt = Mathf.Min(0.1f, Time.deltaTime);
            frame = Mathf.Lerp(frame, Mathf.Clamp(Time.unscaledDeltaTime, 0.001f, 0.2f), 0.05f);
            bool running = Screen == Screens.Race || Screen == Screens.Results;
            if (running)
            {
                inputs[Me] = Controls.Read(Race.Time >= 0);
                ahead += dt;
                while (ahead >= (float)Race.Dt)
                {
                    ahead -= (float)Race.Dt;
                    Race.Step(inputs);
                    foreach (var e in Race.Events) On(e);
                    Race.Events.Clear();
                }
                KeepSmooth(Time.unscaledDeltaTime);
            }
            var shot = Screen == Screens.Menu ? Shot.Garage : Mine.Finished > 0 ? Shot.Finish : Race.Time < -2.1 ? Shot.Intro : Mine.Look ? Shot.Back : Shot.Race;
            Visuals.Pose(shot == Shot.Garage);
            hud.Count();
            view.Draw(Race, running ? ahead / (float)Race.Dt : 1, dt, Me, shot);
            if (Screen != Screens.Paused) sounds.Drive(Mine, Race, (float)inputs[Me].Throttle, Screen == Screens.Race && Mine.Finished == 0, dt);
            if (!running) return;
            if (finishing > 0 && (finishing -= dt) <= 0)
            {
                Show(Screens.Results);
                sounds.PlayMusic(Mood.Menu);
            }
            var p = Track.Main.At(Mine.Spot.S);
            bool lost = !Roaming && Mine.Spot.Off < 4 && Mine.Speed > 5 && Mine.Spin <= 0 && System.Math.Abs(M.AngDiff(M.Atan2(p.Tx, p.Tz), Mine.Dir)) > 2;
            wrong = lost ? wrong + dt : 0;
            hud.Step(dt, wrong > 0.7f);
        }

        /// <summary>Lowers the graphics on machines that keep falling behind.</summary>
        private void KeepSmooth(float dt)
        {
            slow = dt > 1 / 48f ? slow + 1 : Mathf.Max(0, slow - 0.7f);
            if (slow < 40) return;
            slow = 0;
            Visuals.Lower();
        }

        private void On(in GameEvent e)
        {
            view.Handle(e, Race, Me);
            sounds.Handle(e, Race, Me, Field);
            if (e.Type == RaceEvent.Count) hud.Shout(e.N == 0 ? "Rush!" : e.N.ToString());
            if (e.Kart != Me) return;
            switch (e.Type)
            {
                case RaceEvent.Lap:
                    bool last = e.N == Race.Laps;
                    hud.Shout(last ? "Final lap!" : $"Lap {e.N}");
                    sounds.Lap(last);
                    if (last) hud.Call(Caller.Say(Caller.Last));
                    break;
                case RaceEvent.StartBoost: hud.Call("Perfect start!", 2); break;
                case RaceEvent.StartStall: hud.Call("Too many revs! The engine flooded.", 2.5f); break;
                case RaceEvent.Hit: hud.Call(Caller.Say(Caller.Hit)); break;
                case RaceEvent.UseItem: hud.UsedItem(); break;
                case RaceEvent.Skipped: hud.Call("You skipped a big bit! Back you fly, to give that stretch another try.", 4.5f); break;
                case RaceEvent.Rescue: if (!hud.Calling) hud.Call("Up, up and out you go, mind the edge now, take it slow!"); break;
                case RaceEvent.Launch: if (!hud.Calling) hud.Call("Over the canyon, look at that, hold on tightly to your hat!"); break;
                case RaceEvent.Overtake:
                    if (e.N == 1) hud.Call(Caller.Say(Caller.Lead));
                    else if (!hud.Calling && Random.value < 0.3f) hud.Call(Caller.Say(Caller.Climb));
                    break;
                case RaceEvent.Finish:
                    hud.Shout("Finish!", true);
                    hud.Verdict(e.N);
                    if (Best <= 0 || Mine.Finished < Best) Best = (float)Mine.Finished;
                    Race.Autopilot(Me);
                    finishing = 2.6f;
                    break;
            }
        }
    }
}
