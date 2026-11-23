// Global three.js settings that must be in place before any colour or material is created, so
// this module is imported first.
//
// Colours are managed the modern way: hex colours and canvas textures are sRGB, lighting is done
// in linear light, and the last pass of the frame tone-maps it and converts it back for the
// screen (see world.js).
import * as THREE from 'three';

THREE.ColorManagement.enabled = true;
