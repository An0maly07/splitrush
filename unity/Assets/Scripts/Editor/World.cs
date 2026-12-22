using System;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Text;
using UnityEngine;
using UnityEngine.Rendering;

namespace SplitRush.Editing
{
    /// <summary>Reads Art/World.bytes, which tools/unity-export makes from the browser version.</summary>
    public sealed class World
    {
        [Serializable] public sealed class Shape { public string name; public int verts, pos, normal, colour, uv, lie, index, indices; public bool wide; }
        [Serializable]
        public sealed class Paint
        {
            public string kind, colour, emissive, map, bumps, deep, shallow;
            public int grain;
            public float glow, force, coat, sway, bounce, near, far, flow;
            public bool glowMap, soft, painted, twoSided, fog, receive, cut;
        }
        [Serializable] public sealed class Thing { public int mesh, material; public float[] at; public bool cast; public string tag, name; }
        [Serializable] public sealed class Group { public int mesh, material, start, count; public float reach; public bool cast; }
        [Serializable] public sealed class Joint { public string role; public int parent, mesh, material; public float[] p, r, s; public bool cast; }
        [Serializable] public sealed class Rig { public string id, character, name, tag, kart; public Joint[] joints; }
        [Serializable]
        public sealed class Head
        {
            public Shape[] meshes;
            public Paint[] materials;
            public Thing[] statics, meadow, props;
            public Group[] groups;
            public Rig[] rigs;
            public int spots;
            public float[] map;
        }

        public readonly Head All;
        private readonly byte[] blob;

        public World(string path)
        {
            using var file = new GZipStream(File.OpenRead(path), CompressionMode.Decompress);
            using var whole = new MemoryStream();
            file.CopyTo(whole);
            var bytes = whole.ToArray();
            int head = BitConverter.ToInt32(bytes, 0);
            All = JsonUtility.FromJson<Head>(Encoding.UTF8.GetString(bytes, 4, head));
            blob = new byte[bytes.Length - 4 - head];
            Buffer.BlockCopy(bytes, 4 + head, blob, 0, blob.Length);
        }

        private float[] Floats(int at, int n)
        {
            var f = new float[n];
            Buffer.BlockCopy(blob, at, f, 0, n * 4);
            return f;
        }

        /// <summary>Eight numbers for every copy of every plant, house and prop: place, turn and size.</summary>
        public float[] Spots() => Floats(All.spots, All.groups.Max(g => g.start + g.count) * 8);

        public Mesh Mesh(int i)
        {
            var s = All.meshes[i];
            var m = new Mesh { name = s.name, indexFormat = s.wide ? IndexFormat.UInt32 : IndexFormat.UInt16 };
            var p = Floats(s.pos, s.verts * 3);
            var points = new Vector3[s.verts];
            for (int v = 0; v < s.verts; v++) points[v] = new Vector3(-p[v * 3], p[v * 3 + 1], p[v * 3 + 2]);
            m.vertices = points;
            if (s.normal >= 0)
            {
                var normals = new Vector3[s.verts];
                for (int v = 0, a = s.normal; v < s.verts; v++, a += 4) normals[v] = new Vector3(-(sbyte)blob[a], (sbyte)blob[a + 1], (sbyte)blob[a + 2]).normalized;
                m.normals = normals;
            }
            var colours = new Color32[s.verts];
            for (int v = 0, a = s.colour; v < s.verts; v++, a += 4) colours[v] = s.colour < 0 ? new Color32(255, 255, 255, 0) : new Color32(blob[a], blob[a + 1], blob[a + 2], blob[a + 3]);
            m.colors32 = colours;
            if (s.uv >= 0)
            {
                var f = Floats(s.uv, s.verts * 2);
                var uv = new Vector2[s.verts];
                for (int v = 0; v < s.verts; v++) uv[v] = new Vector2(f[v * 2], f[v * 2 + 1]);
                m.uv = uv;
            }
            if (s.lie >= 0)
            {
                var f = Floats(s.lie, s.verts * 3);
                var lie = new Vector3[s.verts];
                for (int v = 0; v < s.verts; v++) lie[v] = new Vector3(f[v * 3], f[v * 3 + 1], f[v * 3 + 2]);
                m.SetUVs(1, lie);
            }
            // Mirrored shapes need their triangles the other way round.
            var t = new int[s.indices];
            for (int k = 0; k < t.Length; k++) t[k % 3 == 0 ? k : k % 3 == 1 ? k + 1 : k - 1] = s.wide ? BitConverter.ToInt32(blob, s.index + k * 4) : BitConverter.ToUInt16(blob, s.index + k * 2);
            m.triangles = t;
            m.RecalculateBounds();
            return m;
        }
    }
}
