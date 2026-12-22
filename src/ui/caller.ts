/** The rhyming race caller. Kept in one place so it can be translated. */
export const LINES = {
  start: ['Hold on tight and hold on fast, somebody has to finish last!', 'Springs are sprung and wheels are round, off they bounce on wobbly ground!'],
  lead: ['Up in front and feeling fine, what a very wobbly line!', 'Look who took the lead today, everyone get out the way!'],
  climb: ['Zip and zoom and past they go, that was not remotely slow!', 'One more kart is left behind, bouncy, bold and unrefined!'],
  hit: ['Bonk and boing and round they spin, still a chance to go and win!', 'Oopsy daisy, what a splat, no one saw a thing like that!'],
  last: ['One lap left, the band plays quick, choose your corners, take your pick!', 'Last time round the mushroom bend, everybody bounce to the end!'],
  win: ['First across with style to spare, throw confetti in the air!', 'Round the bend and up the hill, first place taken, what a thrill!'],
  podium: ['On the podium, what a run, second helpings, so much fun!', 'Quick and clever, nearly there, shiny medal, windswept hair!'],
  rest: ['Not the front but still good cheer, everybody bounces here!', 'Wobbly wheels and muddy knees, one more go at Spring Hollow, please!'],
};
export const say = (k: keyof typeof LINES) => LINES[k][Math.floor(Math.random() * LINES[k].length)];
