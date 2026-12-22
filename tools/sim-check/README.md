Checks that the C# race rules in `unity/Assets/Scripts/Sim` play out exactly like the browser version in `src/sim`.

    node tools/sim-check/trace.mjs /tmp/trace.bin        # records races with the browser rules, and writes SpringHollow.cs
    dotnet run -c Release --project tools/sim-check -- /tmp/trace.bin

Both sides use the same hand-written sin, exp and so on (`exact.mjs` and `Exact.cs`), because the built-in ones differ in
the last digit from one machine to the next. Every number has to match to the last bit.
