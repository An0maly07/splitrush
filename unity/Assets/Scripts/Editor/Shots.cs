using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace SplitRush.Editing
{
    /// <summary>
    /// Plays a race by itself and saves pictures of it to unity/Builds/Shots. Without a window:
    ///   Unity -batchmode -projectPath unity -executeMethod SplitRush.Editing.Shots.Take
    /// Leave out -quit, because Unity closes by itself when the pictures are done.
    /// </summary>
    public static class Shots
    {
        private const string Asked = "SplitRush.Shots";

        [MenuItem("Split Rush/Take test pictures")]
        public static void Take()
        {
            if (!File.Exists(Builder.ScenePath)) Builder.Build();
            EditorSceneManager.OpenScene(Builder.ScenePath);
            SessionState.SetBool(Asked, true);
            EditorApplication.EnterPlaymode();
        }

        // Entering play mode reloads the scripts, so pick the job up again on the other side.
        [InitializeOnLoadMethod]
        private static void Resume() => EditorApplication.playModeStateChanged += state =>
        {
            if (state != PlayModeStateChange.EnteredPlayMode || !SessionState.GetBool(Asked, false)) return;
            SessionState.EraseBool(Asked);
            var f = new GameObject("Filmer").AddComponent<Filmer>();
            f.folder = Path.GetFullPath("Builds/Shots");
            f.done = () =>
            {
                Debug.Log("Split Rush: all test pictures are in unity/Builds/Shots");
                if (Application.isBatchMode) EditorApplication.Exit(0);
                else EditorApplication.ExitPlaymode();
            };
        };
    }
}
