# Kohle-Alarm!

[![The Coal King has an army. You have a snowman.](kohle/cover.png)](https://aeberhard.ai/kohle-alarm.html?lang=en)

**[Play in English](https://aeberhard.ai/kohle-alarm.html?lang=en)** · **[Auf Deutsch spielen](https://aeberhard.ai/kohle-alarm.html?lang=de)** · [The Christmas room](https://aeberhard.ai/stube.html#kohle)

I set out to organise Secret Santa for my family. By Christmas Eve I had a flying snowman, a dog that could steal a crown and an international jury to assess the elegance of a crash.

This is the little arcade game that escaped from our Advent calendar. Between 3 and 24 December, a new twist arrived every day. On day 13 a goblin got a saucepan helmet. By day 19 there was a coal dragon. You can play the whole mix year-round.

## Pick a fight

**Play** starts over the village. Dodge coal, catch presents and try the Swiss power-ups. Raclette sticks to enemies. The alphorn sends out shock waves. The cowbell bounces off the walls. A boss arrives every fifth wave, starting with the Coal King.

**Royal duel** takes you straight to the king. Three lives, no reindeer, no starting shield. The clock stops on the final hit. Win and you can copy a link challenging somebody to beat your time. Lose and you can ask the jury for a slow-motion replay.

<p>
  <img src="docs/arcade.png" width="31%" alt="Snowballs and power-ups over the village">
  <img src="docs/duel.png" width="31%" alt="The first royal duel against the Coal King">
  <img src="docs/replay.png" width="31%" alt="The jury gives a perfect ten for Christmas spirit">
</p>

| Input | Move | Pause or resume |
| --- | --- | --- |
| Touch | Drag anywhere on the playfield | On-screen buttons |
| Mouse | Move over the playfield | On-screen buttons |
| Keyboard | Arrows or WASD | P or Escape |
| Standard gamepad | Left stick or D-pad | Menu |

Snowballs fire automatically. On a gamepad, A starts a run, X starts a duel and B pauses or returns to the menu. On a phone you can steer from below the snowman to keep him in view.

## Run locally

Clone or download the repository and serve the directory over HTTP. There is no build step.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [localhost](http://127.0.0.1:8000/). Use the language switch or add `?lang=de` or `?lang=en`. To host your own copy, serve `index.html` and the `kohle/` directory together with the license and artwork notice. Update the site links and preview metadata for your own deployment.

The tests use the built-in Node.js test runner. I use Node 22.

```sh
npm test
```

## Inside the snow globe

- [The engine](kohle/engine.js) simulates a 400 × 640 world, scales the canvas to the screen and adapts the drawing resolution on slower devices. The duel uses a fixed 60 Hz simulation step.
- [The calendar](kohle/calendar.js) pairs the 22 Advent variants with their attack patterns, costumes and Blender renders. [Encore](kohle/encore.js) ties the sight gags to actual hits, pickups and boss health.
- [The replay](kohle/replay.js) keeps a rolling buffer of at most 26 frames from the game canvas. Reduced motion skips the animated replay. You can still save a snapshot.
- [Sound effects](kohle/effects.js) are synthesised in the browser. The site needs no external fonts, media service or game server.

Scores, times and the sound preference stay in the browser. The optional duel link carries only a target time in the URL fragment. Anyone can edit a target. It never counts as a win or changes a record. The public game has no accounts, analytics or shared leaderboard.

## Credits and reuse

Made in Switzerland by [Patric Aeberhard](https://aeberhard.ai/).

Code and documentation are available under [MIT](LICENSE). Game artwork and screenshots are available under [CC BY 4.0](ARTWORK.md).
