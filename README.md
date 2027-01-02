# Mindspeck

A second brain for people who work with AI. Every message, note and file you bring in becomes a dot in a brain, and every project gets its own colour. Ask for something in the chat and the window shows it.

It runs entirely on your computer. The record is one file, `~/.dotmind/record.db`. The app was called Dotmind until version 1.7.3, and that folder kept its name so that nothing has to move. Now and then it asks GitHub whether there is a new version, and sends nothing about you or your notes.

## Start it

[Download it for Windows](https://github.com/goonsn/mindspeck/releases/latest/download/Mindspeck-Setup.exe) and open the file. It installs the app for you alone and adds a desktop shortcut. After that it finds new versions by itself, and you press Update.

The installer isn't signed, so Windows may ask before it opens the first time.

**On a Mac**, download it [for Apple chips](https://github.com/goonsn/mindspeck/releases/latest/download/Mindspeck-mac-arm64.dmg) (M1 and newer) or [for Intel](https://github.com/goonsn/mindspeck/releases/latest/download/Mindspeck-mac-x64.dmg), open the file and drag Mindspeck into Applications. It isn't signed by Apple, so the first time macOS refuses to open it. Then go to System Settings, Privacy & Security, scroll down and press Open Anyway.

The first time it opens, it asks which AIs you use and shows how to bring in the chats of each one, step by step. The same steps are under Add, as “Set up step by step”.

To build it yourself, run `npm install`, then `npm run dist`. It makes `release/Mindspeck-Setup.exe`, and `release/latest.json`, which tells installed copies about it. `npm start` runs it without installing. It needs Node 24 or newer. The Mac app can only be built on a Mac, with `npm run dist:mac`. `.github/workflows/mac.yml` does that on GitHub's and adds the files to a release.

## On your phone

There is an Android app with everything in it, and all your notes are on the phone itself. It syncs with your computer, or with another phone, over your own Wi-Fi: More, then Connections on the computer and Devices on the phone. Away from home you can save all your notes to one file, with a password if you like, and open it on the other device.

[Download it here](https://github.com/goonsn/mindspeck/releases/latest/download/Mindspeck.apk) and open the file on your phone. After that it finds new versions by itself, and you press Update.

`npm run phone` makes `release/Mindspeck.apk`, and `release/phone.json`, which tells installed copies about it. The newest GitHub release always holds the files for Windows, the Mac and the phone, and the phone app a second time as `Dotmind.apk`, because phones with 1.7.2 or older ask for that name. It needs Android's build tools and a JDK, and no Gradle. Set `ANDROID_HOME` and `JAVA_HOME` to where yours are.

## Making it yours

The button with three sliders, top right on the Brain page, opens View: what shows, how it turns, and the switch for **specksight**. Everything else is in specksight, and changes while you watch.

- **Form**: slide to Anatomy to pick a shape (brain, nervous system, heart, lungs, eye, cells, DNA and more), or to specksight for the same dots as 30 graphs
- **An eye that looks at your mouse**, or at your finger on a phone. Its pupil is wide on a dark page and small on a light one. All of it can be turned off in specksight, under the forms
- **A skeleton you can pull on**: grab one of the points on its hands, feet, elbows, knees or head, and it swings back when you let go
- **A heart that keeps your pace**: it beats faster on days you wrote a lot
- **Sound effects** for the exploded view, opening an organ and leaving it, the way down to the cells, dots that change places and the lightning, with a switch and a volume
- **2D / 3D**: every graph can be drawn flat, with thin outlines, or as a solid thing to walk around
- **Growing body**: a shape that starts as a few dots and builds itself as entries come in. AI chats fill the brain, notes and files the spinal cord and nerves, and after that a skeleton grows, bone by bone, with its organs. Press E, or the Exploded view button, to take the whole body apart and see every organ. Click a part to zoom in on the notes it holds, and look closer to see its cells
- **Hold a name** on the brain or a graph, and lightning runs from it to every entry it stands for
- **Connections**: rows of dots between related entries, on from the start, or as strands or lightning
- **Mix projects together**: every colour through the whole brain, or each project in its own part
- **Colours**: how strong the project colours are, six themes, or your own colour for everything

Click the name in the corner to move between spaces: mindspeck shows everything, and mindspeck build, mindspeck money and the rest show the projects you put in them.

## What's next

The tab What's next asks if you want to find a connection. Say yes and your own Claude or Gemini reads through your projects, picks the ones that may belong together, compares their entries and keeps only what the entries on both sides show. You can also pick two subjects yourself, or ask in your own words. Each subject gets half a brain, with lines between the entries that belong together. It suggests questions too, and looks them up online on a button press, with its sources. Nothing is read before you say so. The phone uses the AI on your computer for that. Entries you mark private are never sent.

The second part of the page, Changed my mind, shows where you said one thing and later the opposite. Your AI only gets your own words for this, never private entries, and a pair is shown only if both quotes stand word for word in your entries. You choose which one still counts. The other one keeps its place, says so in its entry, and every AI that reads your record is told which one to go by. You can change that at any time.

## What goes in

- **Claude Code** sessions, kept up to date as you work. Codex sessions the same way.
- **ChatGPT, Claude and Gemini exports**, dropped in as the .zip you were sent. Gemini's comes from Google Takeout, under My Activity.
- **Folders of notes**, such as an Obsidian vault. Changes are picked up.
- Anything you tell it: "remember that…"

## Connecting an assistant

The Connections page connects Claude Code, the Claude app, Antigravity and Gemini CLI with one button each, and gives the settings to paste for Cursor, Codex and others. A connected assistant can save things straight away. It can only read your record after you turn on "Let assistants read my record", and everything it asks for is listed there. Entries you mark private are never handed over.

## The chat

- **No AI** understands plain requests: show, table, first mention, remember, merge, undo. Nothing leaves your computer.
- **Claude** answers through Claude Code on your own plan. What it reads goes to Anthropic.
- **Gemini** answers through Antigravity's command line (`agy`) on your own Google account. What it reads goes to Google.
- **Ollama models** run on your computer. Clear commands skip the model; larger models give much better answers than small ones.

## Credits

The brain, the skull, the skeleton, the hand, the foot, the heart, the liver, the gallbladder, the stomach, the intestines, the kidneys and the airways are made from [BodyParts3D](https://lifesciencedb.jp/bp3d/), © The Database Center for Life Science licensed under [CC Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/). They were turned into dots and joined up for Mindspeck.

The two hands for dragging on a light page are those of [Chromium](https://www.chromium.org/), © The Chromium Authors, under its [BSD licence](https://chromium.googlesource.com/chromium/src/+/main/LICENSE), with black and white swapped.

The heartbeat is cut from “Intense Cinematic Heartbeat Sound Effect” by LensPulse, from [Pixabay](https://pixabay.com/service/license-summary/). The other sounds are made from noise and sine waves by `scans/sounds.py`.

## Working on it

`npm run dev` starts the page with live reload, `npm test` runs the tests, `npm run check` checks types.

- `server/actions.ts`: everything the window, chat and assistants can do, in one list
- `server/store.ts`: the record itself
- `web/src/brain/`: the brain's shape and drawing
- `phone/`: what makes the same window and record run on Android
