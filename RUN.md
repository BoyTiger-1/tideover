# Run Tideover

Needs Node 20 or newer. No keys, accounts or environment variables.

```sh
cd ~/Documents/Hackathons/forgehacks/app
npm install
npm run build
npm run preview
```

Open http://localhost:5108/

Use this production build for the video and for testing offline mode. `npm run dev` serves the same app on the same port with live reload, but without the offline cache.

Tests:

```sh
npm test                       # 79 unit tests, including a check of the browser model against PyTorch
npm run e2e                    # 26 checks of the user journeys in headless Chromium (server must be running)
OFFLINE=1 npm run e2e          # 27 checks: the same, plus switching the network off (production build only)
```

The end-to-end run looks for Playwright's headless Chromium in `~/Library/Caches/ms-playwright`. If it isn't there, run `npx playwright install chromium-headless-shell`.

To start over in the browser: More, Backup and settings, then "Erase everything".

Publishing: `app/dist` is a static folder with relative paths and hash routes, so it works from a GitHub Pages subfolder as is.

## Rebuilding the data and model

Not needed to run the app. The outputs are already in `app/public/data`.

1. `pipeline/k1/01_build_hourly.py`: Kaggle CPU kernel, about 20 minutes. Downloads about 10 GB of EAGLE-I records and the warning archive, writes hourly county matrices.
2. `pipeline/k2/02_train.py`: Kaggle CPU kernel, about 35 minutes. Labels, training, baselines, held-out scores.
3. `pipeline/03_export.py` and `pipeline/04_gulf_lights.py`: local, seconds. Write the files the app loads (`gulf.json` from the second one is no longer used). The usage line at the top of each lists its inputs.
4. `pipeline/06_lights_hospitals.py`: local. Places the lights and the hospital list.
5. `pipeline/k3/05_safety_and_places.py`: Kaggle kernel, about 9 minutes on a GPU. Networks for the caution-rule test, what followed each kind of warning, and which neighbours kept their lights.
6. `pipeline/07_safety_rule.py`: local, a few minutes. Scores the rule and writes the files for "Where you'd go" and "Storm coming".

Replace `KAGGLE_USERNAME` in each `kernel-metadata.json` with your own before pushing a kernel.
