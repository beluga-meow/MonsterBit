import Phaser from 'phaser';
import { WorldScene } from './scenes/WorldScene.js';

/**
 * Boot the Phaser canvas. Handlers are supplied by the app shell so the scene
 * never talks to the DOM or the save system directly.
 */
export function startGame(parent, handlers) {
  return new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    backgroundColor: '#141624',
    pixelArt: true,
    roundPixels: true,
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      width: 960,
      height: 540,
    },
    physics: { default: 'arcade', arcade: { debug: false } },
    scene: [new WorldScene(handlers)],
  });
}

export { Phaser };
