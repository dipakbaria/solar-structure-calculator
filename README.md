# Solar Structure Cutting Calculator — Android App

<p align="center">
  <img src="icon-512.png" width="128" alt="Solar Structure App Icon" />
</p>

Offline Android app for calculating **12° solar panel mounting structure** GI pipe cutting lengths, miter angles, marking drops, purlin welding marks, and live 2D/3D CAD diagrams.

## Download APK
Go to the **Releases** tab on GitHub and download **`SolarStructureCalculator-v1.1.apk`** directly to your Android phone (Android 7.0+).

## Features
- **100% Offline** — works at rooftop / workshop sites without internet
- **Direct Panel Count + Rows + Columns + Total Legs** (fully synced into pipe cuts & diagrams)
- **Three-Way Leg & Angle Solver** — `Back → Front`, `Front → Back`, and **`Both → Angle`** (enter both Front & Back leg heights + distance `D` to auto-calculate exact tilt angle!) (`inch` / `feet` / `mm`)
- **12° Leg Miter Cut Guide** — `78°` long / `102°` short / `90°` flat base + exact marking drop (`mm` & `in`)
- **Editable Pipe Sizes** — Legs (`40×60 mm`), Rafter (`14 ft`, `40×60 mm`), Purlin (`40×40 mm`), plus `20 ft` GI pipe stock count
- **4 Live Interactive Diagrams** — Side Elevation, Top/Plan View, Leg Cut Detail, 3D Isometric View
- **Native Android Print / PDF Cut Sheet** & **CSV Share**

## Build Automatically via GitHub Actions
Every push to `main` runs `.github/workflows/build-apk.yml` to compile the APK and publish it under **Actions Artifacts** and **Releases**.
