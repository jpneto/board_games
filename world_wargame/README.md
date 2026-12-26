# World Wargame II

A hex wargame for up to six people, alone against the computer, on one screen, or online.

## Put it on GitHub Pages

1. Put all these files in a repository, with `index.html` at the top level.
2. In the repository, open Settings, then Pages. Choose "Deploy from a branch", your main branch and the folder `/ (root)`.
3. After a minute or two the game is at `https://YOUR-NAME.github.io/YOUR-REPOSITORY/`.

There is nothing to build or install.

## Play online

1. The host starts a game and presses **Online**, then **Open this game to friends**.
2. Beside a nation, the host presses **Invite** and sends the invitation link to one friend.
3. The friend opens the link, types a name, presses **Make my reply** and sends the reply back.
4. The host pastes the reply and presses **Connect**. Repeat for each friend.

Each nation is played by a person or by the computer, and the host can change this at any time in the Online room.
The host's page holds the game, so it must stay open. If a friend drops out, the host presses **Invite again**.

The players' browsers connect directly to each other (WebRTC). A public STUN server only tells each browser its own
internet address. If somebody's network blocks direct connections, add a TURN relay to the `ICE` list in `net.js`.

## Files

`engine.js` the rules, with every open choice listed in `HOUSE` · `ai.js` the computer players · `orders.js` what a player
can do · `net.js` online play · `board.js` the map · `ui.js` the page · `map-data.js` and `icons.js` data from the map and unit sheet
