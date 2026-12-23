# PracticeAim - Development

This project contains the development environment and compilation pipeline for PracticeAim, a lightweight standalone config + cs_script extracted from [**PracticeUtils**](https://github.com/xLeiti/PracticeUtils).

All development happens inside Visual Studio Code - no need for Hammer. We develop in TypeScript, compile that to JavaScript, then compile that to ValveJavaScript using the `resourcecompiler.exe` provided by Valve. 

## Installation

1. Drop the project files inside `Counter-Strike Global Offensive\content\csgo\cfg\practiceaim`. 
   *(You can find this directory by opening the CS2 properties in Steam).*

   <img width="836" height="597" alt="Screenshot 2026-11-15 195652" src="https://github.com/user-attachments/assets/7cfa5381-5cc1-4bf8-b85c-d80ca797b61e" />
2. Open the entire `practiceaim` folder in Visual Studio Code.
3. Install the recommended VS Code extensions:
   - `local-cs2-tools.cs2-panorama-css-validator`  -  Adds completion suggestions and validation to cs2's custom panorama css properties.
   - `mario-morales-ortega.cs2-cfg-syntax`  -  Adds syntax highlighting to cs2's `.cfg`-files.
   - `condor304.task-buttons`  -  Adds a dedicated **Compile** button to run the build-task.
4. Install the [**PracticeAim**](https://github.com/xLeiti/PracticeAim) config package at `Counter-Strike Global Offensive\game\csgo\cfg\practiceaim` if not done already.

## Compilation

Use the **Compile** button in the bottom left corner of VS Code to compile the script.

<img width="410" height="131" alt="Screenshot 2026-11-15 201722" src="https://github.com/user-attachments/assets/28e1c447-5de6-4539-898c-681681de0bef" />

The compilation pipeline is:

| Source | Intermediate | Output |
| --- | --- | --- |
| `practiceaim.ts` | `practiceaim.js` | `practiceaim.vjs_c` |
| `practiceaim.xml` | — | `practiceaim.vxml_c` |
| `practiceaim_graph.xml` | — | `practiceaim_graph.vxml_c` |
| `practiceaim_graph_lowfps.xml` | — | `practiceaim_graph_lowfps.vxml_c` |
| `practiceaim.css` | — | `practiceaim.vcss_c` |

The `resourcecompiler.exe` automatically mirrors the compiled files from the `content` directory into the `game` directory:

`Counter-Strike Global Offensive\content\csgo\cfg\practiceaim` 🡆 `Counter-Strike Global Offensive\game\csgo\cfg\practiceaim`

## Important Note

After every recompile, you have to relaunch the game for the changes to take effect. Valve caches the script files when they are initially loaded.

## Useful Tools and Links

Inspect game files with https://github.com/ValveResourceFormat/ValveResourceFormat.

Useful documentation can be found at https://www.source2.wiki/Basics/installS2Sdk?game=cs2 and https://developer.valvesoftware.com/wiki/Main_Page.

Beginner tutorials for cs_script: https://www.youtube.com/watch?v=EvY--qdS69o&list=PL6l5sUxEiOGnxkVledCwAjZc8hAJZd7m8&index=14