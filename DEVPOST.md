# Devpost submission text

Copy each block into the matching field. The video link is still to be added.

## Project name

Tideover

## Tagline (under 200 characters)

Will the battery outlast the outage? A forecast and a leave-by time for homes that run on oxygen concentrators, ventilators and feeding pumps.

## Track

AI for Social Good

## Short description

Tideover forecasts how long a power outage will last, compares that with a household's backup power, and tells them when to leave. It uses a small neural network we trained on five years of U.S. outage records, and it runs on the phone with no internet.

## Inspiration

When Hurricane Beryl hit Houston in July 2024, more than half the county lost power, some homes for over a week. Texas counted at least 36 deaths by the end of that month, and some were from heat in homes with no electricity.

About 3.2 million people on Medicare use medical equipment that plugs into the wall. In an outage they can see a map of how many customers are out, and they can read the watt-hours on the battery. Nobody tells them whether one will outlast the other. We wanted to answer that.

## What it does

Three taps give a first answer: what can't stop, what would run it, where you live. "If the power failed now, you'd have 5 h 40 min."

After that the whole app changes with the state of the power.

**Power on.** You make the number true and get help lined up. Search for a device or read the watts off its label, and pull a plug to see how many hours it buys. Enter an oxygen cylinder's gauge. Test the battery once a month. Run a timed drill, and its minutes come off your leave-by time. Send people a link, and when they say what they could do, their porch light comes on. Print a card for the fridge and a letter to the electric company.

**Storm coming.** The app reads the National Weather Service forecast, counts back from the first dangerous hour, and gives you one task at a time.

**Power out.** One tap. The screen goes dark and shows one number: be out of the door in 2 h 3 min. Under it is one step at a time, starting with "Is everyone breathing easily?" It says what to unplug, what to take and whom to call. If you type in the customer count from your utility's map, the forecast gets sharper.

You can also live through real storms from 2024 and 2025 with your own equipment, then see what really happened. Another page runs your kit through your county's ten worst outages, and another shows which nearby counties kept their lights.

Counties get their own desk. It ranks tonight's outages by how many people on powered medical equipment are likely to still be dark in eight hours, and sizes a battery-loan scheme from past outages.

## How we built it

The outage data is EAGLE-I from Oak Ridge National Laboratory, which counts customers out in every U.S. county every 15 minutes. It doesn't follow single homes, so we used a bound. A home that is dark now and still dark in ten hours was dark the whole time, so those homes can't outnumber the lowest count seen in between. That gives a training target that leans toward "still out".

We joined the counts to the National Weather Service warning archive and trained a small PyTorch network from scratch on 2.5 million moments from 705,000 county outages, 2018 to 2022. It has 66,925 weights. We hid groups of inputs at random during training, so it still answers when all you know is your county and the time.

The app is React and TypeScript. The network, the battery simulator and the decision rule all run in the browser, and a service worker keeps everything available offline. Households see one street of 100 homes, drawn in WebGL, whose windows go dark at the county's real rate. County pages see the same night from above.

There is no API key and no hosted AI. What you enter stays on your device, apart from what you put in a link you choose to send.

## Challenges we ran into

Outage feeds drop to zero when a utility's website fails, which looks exactly like everyone getting power back. We had to repair those gaps by rule, and leave out about 4 million county-hours we couldn't judge.

The harder one was the worst storms. In 2024 and 2025, with over half a county out, the model expected 32% of homes dark a day later, and 37% were. We added a rule: in a severe storm, check the pessimistic edge of the forecast before saying "you can wait". Then we tested the rule on 2,798 severe storms from 2018 to 2023, using networks that had never seen those years. With 8 hours of battery, it cut the share of waiting homes left in the dark from 6.4% to 2.8%. It also told far fewer people they could wait, and a plain stricter limit did just as well. We kept it, and all of that is on the "How the forecast works" page.

## Accomplishments that we're proud of

We tested on 321,296 county outages from 2024 and 2025 that the model never trained on. When it says 30%, about 30% of homes are still dark, at 4 and 8 hours ahead. Its average miss is 12.6 points, against 14.7 for a lookup table and 18.6 for an average curve. LightGBM ties it, and we say so.

With 8 hours of battery and a 10% risk limit, it tells 31% of homes they can stay, and 5.6% of those are still dark when the battery ends. The lookup table gets that wrong 9.8% of the time.

And it works in airplane mode, which matters for an app about losing power.

## What we learned

County totals can say something about one home if you are careful about which direction you might be wrong. We also learned to look at the worst storms separately. The averages looked fine and hid the problem. And testing our own fix on other years showed us that our reason for it was only half right.

## What's next for Tideover

Nobody who lives with this equipment has used it yet, and that comes first: caregivers, then a respiratory therapist and a county emergency office. After that, a reliable live feed of county outages, a Spanish version, and a better forecast for hurricanes.

## Built with

pytorch, python, typescript, react, vite, webgl, service-worker, d3-geo, playwright, vitest, kaggle, lightgbm, eagle-i, national-weather-service-api

## Links

- Code: https://github.com/BoyTiger-1/tideover
- Try it: https://boytiger-1.github.io/tideover/
- Video: [YouTube link, 3 minutes or less]

## Images, in this order

1. `docs/02-today.png` (thumbnail)
2. `docs/04-power-out.png`
3. `docs/01-one-night.png`
4. `docs/03-storm-coming.png`
5. `docs/06-devices.png`
6. `docs/08-people.png`
7. `docs/09-worst-nights.png`
8. `docs/10-where-to-go.png`
9. `docs/13-county-desk.png`
10. `docs/15-phone.png`
11. `docs/12-practice.png`
12. `docs/07-battery-and-oxygen.png`
13. `docs/11-on-the-fridge.png`
14. `docs/05-leave-now.png`
15. `docs/14-forecast.png`

## If it is also entered elsewhere

**Smart Infrastructure.** Tideover turns two public feeds, county outage counts and weather warnings, into a restoration forecast for every U.S. county with enough records. An emergency office can rank tonight's outages by people on medical equipment, and size a battery-loan scheme from its own county's history. Both export to CSV.

**AI for Humanity.** The AI is a small network trained from scratch on public data. It runs on the phone with no account and no connection. When information is missing or old, it leans towards leaving early and says why. We publish where it fails.

## Answers to what the rules ask for

**Problem and target users.** People at home on electricity-dependent medical equipment, and their caregivers, have to choose between waiting out an outage and moving. They have no estimate of how long it will last. County emergency managers have the same problem at a larger scale: whom to call first.

**Technical approach and how AI is used.** A neural network trained from scratch on public outage records gives the chance the power is still out at each hour for the next week. A simulator works out when the household's backup ends. A simple rule turns the two into a leave-by time. The model runs on the device.

**How it creates real-world impact.** It turns public data that already exists into a decision a caregiver can act on. It costs nothing to run, needs no account, and covers every U.S. county with enough records. It has not been trialled with patients, so we claim a measured forecast and not a measured health outcome.

**What was added if built on an existing project.** Nothing was carried over from an earlier project. Open-source libraries and public datasets are listed in the README.
