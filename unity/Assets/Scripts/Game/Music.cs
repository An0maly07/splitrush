using System.Collections;
using System.Collections.Generic;
using System.IO;
using UnityEngine;
using UnityEngine.Networking;

namespace SplitRush
{
    public enum Mood { Menu, Race, Explore }

    /// <summary>Plays a different song each race. Songs are fetched one at a time, so they don't hold up the start.</summary>
    public sealed class Music : MonoBehaviour
    {
        private const float Volume = 0.62f, Fade = 0.5f;

        /// <summary>Song files, with their names and composers.</summary>
        private static readonly Dictionary<string, string> Titles = new Dictionary<string, string>
        {
            ["managing-mischief"] = "Managing Mischief by Bryan Teoh", ["going-bananas"] = "Going Bananas by Bryan Teoh", ["hillbilly-swing"] = "Hillbilly Swing by Kevin MacLeod",
            ["take-the-ride"] = "Take the Ride by Bryan Teoh", ["wakka-wakka"] = "Wakka Wakka by Bryan Teoh", ["busybody"] = "Busybody by Bryan Teoh",
            ["village-tarantella"] = "Village Tarantella by Kevin MacLeod", ["pickled-pink"] = "Pickled Pink by Kevin MacLeod", ["city-sunshine"] = "City Sunshine by Kevin MacLeod",
            ["silly-boy"] = "Silly Boy by Rafael Krux",
        };
        private static readonly string[][] Sets =
        {
            new[] { "managing-mischief" },
            new[] { "going-bananas", "hillbilly-swing", "take-the-ride", "wakka-wakka", "busybody", "village-tarantella" },
            new[] { "pickled-pink", "city-sunshine", "silly-boy" },
        };

        private readonly List<string>[] bags = { new List<string>(), new List<string>(), new List<string>() };
        private AudioSource source;
        private Mood? mood;
        private string song;
        private Coroutine playing;

        /// <summary>For the pause screen.</summary>
        public string Title => source && source.clip ? Titles[song] : "";

        private void Awake() => source = gameObject.AddComponent<AudioSource>();

        public void Play(Mood next)
        {
            if (next == Mood.Menu && mood == Mood.Menu) return;
            Change(next);
        }

        public void Stop() => Change(null);

        /// <summary>The last lap runs a little faster.</summary>
        public void Hurry() => source.pitch = 1.09f;

        private void Change(Mood? next)
        {
            mood = next;
            if (playing != null) StopCoroutine(playing);
            playing = StartCoroutine(Run());
        }

        private IEnumerator Run()
        {
            while (source.clip && source.volume > 0)
            {
                source.volume -= Volume * Time.unscaledDeltaTime / Fade;
                yield return null;
            }
            Drop();
            while (mood != null)
            {
                song = Next((int)mood.Value);
                string path = Path.Combine(Application.streamingAssetsPath, "music", song + ".mp3");
                using (var get = UnityWebRequestMultimedia.GetAudioClip(path.Contains("://") ? path : "file://" + path, AudioType.MPEG))
                {
                    yield return get.SendWebRequest();
                    if (get.result != UnityWebRequest.Result.Success) yield break;
                    source.clip = DownloadHandlerAudioClip.GetContent(get);
                }
                source.pitch = 1;
                source.volume = Volume;
                source.loop = mood == Mood.Menu;
                source.Play();
                // Pausing the game stops the song too, so go by how far it has played.
                while (source.loop || source.isPlaying || AudioListener.pause) yield return null;
                Drop();
            }
        }

        private void Drop()
        {
            if (source.clip) Destroy(source.clip);
            source.clip = null;
        }

        /// <summary>Songs come out of a shuffled bag, so all of them are heard before any comes round again.</summary>
        private string Next(int set)
        {
            var bag = bags[set];
            if (bag.Count == 0)
            {
                bag.AddRange(Sets[set]);
                if (bag.Count > 1) bag.Remove(song);
            }
            int i = Random.Range(0, bag.Count);
            string next = bag[i];
            bag.RemoveAt(i);
            return next;
        }
    }
}
