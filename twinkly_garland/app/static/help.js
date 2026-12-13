// The "?" texts: what a setting means, how it behaves, an example. Keys: "param.<type>.<key>" wins over "param.<key>".
// The object is strict JSON (tests/test_ui_texts.py reads it). Russian: HELP_RU in ru-help.js.
'use strict';
const HELP_EN = {
"preview_device": "All previews are drawn on the LED positions of this garland, and Play / Save and play go to it.\nExample: pick the tree to see how an effect lies on it before you play it there.",
"sort": "The order of the effects on this page (and in the list of effects to copy from).\n\"As saved\": the order in which they were made.\n\"By name\": A to Z.\n\"By base pattern\": effects whose first layer is of the same kind stand together (all Flame, then all Rings...), by name inside a group.",
"new_effect": "\"From scratch\" starts with one layer of stripes. A button with an effect name opens an unsaved copy of that effect: the original is not changed.",

"mapping": "How a flat picture is put on a tree. It changes nothing on a garland of shape \"wall\".\n\"Front view\": as you see the tree from the front, like on a wall.\n\"From the tip\": the centre of the picture is the top of the tree; rings then run down the tree.\n\"Around the cone\": the side of the cone unrolled; shapes keep their form, a diagonal stripe becomes a spiral.\n\"Wrapped\": left-right goes round the trunk and up-down is the height; good for stripes and waves that should close without a seam.",
"meant_for": "Which garlands the \"random\" command may give this effect to. Saved with the effect. Play and Edit work on every garland anyway.\nExample: an effect made for the tree gets \"tree\", so \"random\" never puts it on the window.",
"name": "The name in the Library. Home Assistant plays the effect by it (live:<name>), so renaming breaks automations that use the old name.\n1 to 32 letters, digits, spaces, _ or -.",
"variations": "Six random versions of the same layers: other slider values and, with fixed colours, another palette. Sensors and masks stay. Click a picture to take it; nothing is saved until you press Save.",

"colour_mode": "\"Fixed\": the colours never change.\n\"Blend by a sensor\": two palettes; the colours slide from the first (sensor low) to the second (sensor high). Example: outdoor temperature from -10 to 25 turns ice blue into warm orange.\n\"Steps by a sensor\": up to 4 palettes; each takes over from its threshold, with a fade of about 1.5 s. Example: power below 500 W green, above 2000 W red.",
"palette": "A row of colours the pattern picks from, dark or low values from the left end, bright or high from the right end.\n\"Own colours\": 2 to 6 colours of your own, spread evenly.",
"step_from": "From which value of the sensor this step is used. Below it the step before stays.\nExample: step 2 from 1000 with a power sensor in watts: colours of step 2 appear above 1000 W.",

"layers": "An effect has 1 to 4 layers. Layer 1 is at the bottom, each next one is mixed on top of it (Tune: mixing, opacity, mask).\nExample: Drifting clouds below, Glitter above with \"add light\".",
"opacity": "How strongly this layer is seen. 0: not at all, 1: fully.\nExample with a sensor: rain that appears only when it rains outside (rain rate 0 to 2 mm/h drives opacity 0 to 1).",
"base": "Makes this layer an even base: every LED lit at this brightness, as the eye sees it, in the colours of the layer; dark places get the middle colour of the palette. 0: off, the layer as it is.\nExample: Plasma at 0.35 below, Glitter above with \"on top\".",
"blend": "How this layer is put on the layers below.\n\"Cover\": replaces them.\n\"Add light\": the lights add up, overlaps get bright and whitish.\n\"Add softly\": the same but never burns out (good default).\n\"Tint\": the layer below is coloured by this one; black hides it.\n\"Brightest wins\": on every LED the brighter of the two.\n\"On top\": a lit LED replaces the one below by as much as it is lit, a dark one leaves it (sparks over a base).",
"mask": "Where on the garland the layer is seen.\n\"Everywhere\", or fading in along a direction: left to right, bottom to top, or from the centre outwards.\nExample: Real fire with \"bottom to top\" and \"the other way round\" stays at the bottom.",
"mask_from": "Where the layer begins to appear, along the direction of the mask: 0 = the start (left, bottom or centre), 1 = the end.\nBefore this place the layer is not seen.",
"mask_to": "Where the layer is fully seen. Between \"fades in from\" and this place it fades in smoothly.\nClose values give a sharp border, far ones a long fade. Example: from 0.4 to 0.6 is a soft edge in the middle.",
"mask_invert": "Swaps the seen and the hidden side of the mask. Example: \"bottom to top\" the other way round shows the layer at the bottom.",
"layer_palette": "\"As the effect\": the colours of the Colours tab (they follow its sensor). A palette here overrides them for this layer only.",
"brightness": "Brightness of the whole effect, after all layers are mixed. Jumps (flash, brighten) stay within it.\nExample with a sensor: illuminance in the room 0 to 200 lx drives brightness 0.3 to 1.",

"sensor": "Lets a Home Assistant entity move this setting by itself. Press, search the entity, pick it: the scale is set from its last 30 minutes, then adjust it.\nIf the entity is unavailable, the effect goes to the middle of the scale. States that are not numbers count as 1 for on, home, playing, cleaning, heat, heating, open, detected, and 0 otherwise.",
"attribute": "Which number of the entity is read: its state, or one of its attributes.\nExample: sun.sun, attribute \"elevation\"; a climate entity, attribute \"current_temperature\".\nAttributes have no history, so there is no chart for them.",
"chart": "The last 30 minutes of the sensor. The vertical marks are the moments the effect would have counted as a jump with the present jump sensitivity: move the sensitivity and watch them.",
"scale": "Two points of the sensor, in its own units, and what the setting is at each. Values in between are in proportion, values outside stay at the ends.\nExample: at 0 W -> speed 0.1, at 3000 W -> speed 1.5. At 1500 W the speed is 0.8; at 5000 W it stays 1.5.\nThe second number may be smaller than the first: more power, slower.\nColours and jumps have no setting here, only the sensor range that counts as low and high.",
"auto": "Ignores the fixed points: the lowest value of the last 30 minutes is \"low\", the highest is \"high\". The range moves with the sensor.\nUse it when you do not know the usual values or they change (network traffic, noise). Do not use it when the colour or speed must mean the same number every day (temperature).",
"reaction": "How fast the effect follows a change of the sensor.\n\"Instant\": at once; a noisy sensor makes the picture jumpy.\n\"Smooth\": most of the way in about 2 s, all of it in about 6 s.\n\"Very smooth\": most of the way in about 15 s, all of it in about 45 s; only slow drifts are seen.\nThis does not delay jumps: they are detected on the raw value.",
"sensitivity": "How big a sudden change must be to count as a jump, compared with the average of the last few seconds.\nLeft: only a change of about half the scale. Right: a change of 2 % already.\nExample: power scale 0 to 3000 W, in the middle a kettle (+2000 W) is a jump, a lamp (+10 W) is not.\nOnly rises and falls that happen fast count; a slow climb never does. At most one jump in 0.8 s, none in the first 4 s after the start.",
"jump_action": "What happens at the moment this sensor jumps, on top of what it drives.\n\"Ring\": a ring spreads from a random LED for 2 s.\n\"Flash\": the whole garland is tinted and fades in about 1 s.\n\"Burst of blinks\": random LEDs blink quickly.\n\"Shooting star\": a light with a tail runs along the wire for 3.5 s.\n\"Brighten\": the lit parts flare up towards white, dark stays dark.\n\"Push a slider\": a setting jumps to a value and glides back.\nExample: front door opens -> ring.",
"jump_color": "\"Its colour\": the colour of the reading this sensor drives, otherwise one of the colours of the palette, another one for every sensor, so you can tell them apart. \"Own colour\": the one you pick.",
"push": "On a jump the chosen setting goes to \"to\" and glides back in about 1 to 2 s. A small jump goes only part of the way.\nExample: a washing machine starts -> the balls' speed jumps to 1.5.\nOnly settings without their own sensor can be pushed (or the one of this sensor).",
"manual": "Tries the effect without waiting for the sensor: the slider pretends the sensor is between low (left) and high (right), \"test a jump\" fires the jump action. It works on the preview only and is not saved.",
"event": "What the whole effect does when its jump sensor jumps (\"nothing happens\": no such sensor).\nFlash (white), ring, blinks, shooting star, brighten, or the own reaction of a layer (balls fly up, a gust of snow, a splash...).\nExample: the doorbell -> flash.",
"jump_only": "A sensor that drives no setting and is only watched for jumps. Up to 8, each with its own action and colour.\nExample: one for the doorbell (flash), one for the washing machine (shooting star).",

"reading": "One value shown in the picture, 0 to 1. Bind a sensor to it; the slider is only used without one.\nExample: the temperatures of three rooms as three stars, scale 15 to 28 degrees.",
"reading_place": "Where the star or the wave source of this reading is: across 0 = left, 1 = right; height 0 = bottom, 1 = top.\nExample: put each room where it is in your flat.",

"live_fps": "Frames a second of a live effect on this garland (2 to 25). More is smoother, but the garland and the Wi-Fi have to keep up; a running effect takes the new value at once.\nExample: 12 is usually enough, lower it if the picture stutters.",
"device_shape": "\"Tree (cone)\": effects can be put on it from the tip, around the cone or wrapped, and the back is dimmed. Enter the width of the tree at its base and its height as the real size.",
"shade": "Only for a tree: the LEDs on the far side shine through it, this much dimmer. 0 = as bright as the front, 100 = dark. It gives the picture a body.",
"aspect": "The real width and height of the area covered by the lights, in any unit. Twinkly stretches a scan to 2:1; with the real size circles are round again.\nExample: a window 120 x 150. Empty = as stored on the device.",
"palette_stops": "The colours of the palette and where each one sits from 0 % to 100 %. Between two stops the colour changes gradually.\nExample: black at 0 %, red at 50 %, yellow at 100 % is a fire. Two stops close together give a hard edge.",

"scan_type": "What is scanned. Flat wall or window: every LED must be visible. Tree from one side: the far side is estimated. Tree from front and back: two views from opposite sides give a 3D layout.",
"scan_style": "How the garland codes the LEDs for the camera.\n\"Hue\": every LED lit in every photo, red = 0, blue = 1 (most robust, dense strings).\n\"Colour bits\": red, green and blue switched on / off, three bits per photo (fewest photos).\n\"White on / off\": one bit per photo.\nIf the chosen style is not read, the scan repeats itself with white.",
"scan_video": "The add-on plays the patterns by itself and the page films them: seconds instead of about a minute. It needs a locked exposure (Chrome on Android). If it does not work out, the photos are taken one by one.",
"scan_fix": "Corrects the found layout before it is written. Rotate and Mirror: when the picture is turned or reversed (phone held sideways). Scale \"keep proportions\": shapes stay true; \"fill the unit box\": stretched to the full size.",

"param.shift": "Turns every hue of this layer's colours round the colour wheel. 0 = the palette as it is, 0.5 = opposite colours; white and black stay.\nExample: red-green palette at 0.5 gives cyan-magenta. With a sensor the colours rotate with the value.",
"param.speed": "How fast the pattern moves. 0 = stands still; with a minus it runs the other way (where the slider allows).",
"param.width": "Share of each period that is lit: small = thin lines with wide dark gaps, 1 = almost no gaps.",
"param.angle": "Direction, in turns of a full circle. 0 = upright stripes moving to the side, 0.25 = level stripes moving down, 0.125 = diagonal.",
"param.cx": "Where the centre is across: 0 = left edge, 0.5 = middle, 1 = right edge.",
"param.cy": "Where the centre is in height: 0 = bottom, 0.5 = middle, 1 = top.",
"param.trail": "How long the picture of the last moments stays. 0 = no trail, high = long smeared tails.",
"param.around": "Only with the tree mapping \"wrapped\": how many times each colour goes round the tree, without a seam. 0 = use the Direction slider instead. At 2, the set of colours repeats twice round the trunk.",

"param.stripes.count": "Number of stripes over the height of the garland. 1 = one wide band, 10 = many thin ones.",
"param.stripes.speed": "Stripes that pass a point each second. 0.3 = one every 3 s; minus reverses the movement.",
"param.stripes.sharp": "0 = soft waves of light that fade into each other, 1 = hard-edged stripes with dark gaps.",

"param.rings.count": "Number of rings per height of the garland: more = closer together.",
"param.rings.speed": "Rings that pass a point each second. Plus: they spread outwards, minus: they close inwards.",
"param.rings.centre": "Height of the centre of the rings: 0 = bottom, 1 = top. With the tree mapping \"from the tip\" keep 0.5 so rings run down the tree.",

"param.spiral.arms": "Number of spiral arms. 1 = one long spiral, 8 = a dense star.",
"param.spiral.twist": "How strongly the arms bend. 0 = straight rays like a wheel, 3 = tightly wound; minus winds the other way.",
"param.spiral.speed": "How fast the spiral turns: arms that pass a point each second. Minus turns the other way.",
"param.spiral.per_arm": "0 = the colour changes from the centre outwards; 1 = every arm has its own colour.",

"param.flame.speed": "How fast the flames flicker and rise. 0.3 = a calm candle, 2 = a wild blaze.",
"param.flame.height": "How high the flames reach: 1 = about the height of the garland, 0.3 = only at the bottom.\nExample: power use drives the height of the fire.",
"param.flame.contrast": "1 = soft glow that fills the area, 3 = separate bright tongues with dark between.",
"param.flame.detail": "Number of tongues of flame: 2 = a few broad ones, 10 = many small ones.",

"param.twinkle.density": "Share of LEDs that light up in each cycle. 0.1 = a few sparks, 1 = almost all.",
"param.twinkle.speed": "Twinkle cycles a second for every LED (each is a little faster or slower).",
"param.twinkle.glow": "Faint light of the palette on the LEDs that are not twinkling. 0 = black background.",

"param.wave.scale": "How much of the palette is seen at once: 1 = all colours once over the height, 0.2 = almost one colour, 3 = repeated three times.",
"param.wave.angle": "The direction the colours move, in turns: 0 = sideways, 0.25 = up-down. Not used when \"Times round the tree\" is on.",
"param.wave.speed": "Palettes that pass a point each second. 0.1 = the whole set of colours in 10 s.",

"param.plasma.scale": "Size of the blobs: 1 = large soft areas, 6 = many small spots.",
"param.plasma.speed": "How fast the blobs flow and change shape. Minus runs backwards.",

"param.clouds.scale": "Size of the clouds: small value = large clouds, high value = many small ones.",
"param.clouds.speed": "Drift of the clouds. Plus: to the left, minus: to the right.",
"param.clouds.contrast": "0.5 = a hazy even sky, 4 = distinct bright clouds on dark.",

"param.ocean.level": "Height of the water surface: 0.2 = shallow, 0.9 = almost full.\nExample: a tank level sensor fills the garland.",
"param.ocean.amp": "Height of the waves: 0.02 = almost flat water, 0.3 = high swell.",
"param.ocean.speed": "How fast the waves travel. Minus: the other way.",

"param.ripple.rings": "Number of rings per height of the garland.",
"param.ripple.speed": "Rings that pass a point each second. Plus: outwards, minus: inwards.",

"param.candy.count": "Number of coloured bands over the height (two or three colours take turns).",
"param.candy.speed": "How fast the stripes move. Minus: the other way.",
"param.candy.wave": "0 = straight stripes; higher = the stripes sway like ribbons and slowly drift.",
"param.candy.colours": "2 = two colours in turn (start and end of the palette), 3 = the middle colour of the palette as well.",

"param.pinwheel.arms": "Number of blades of the wheel.",
"param.pinwheel.speed": "Blades that pass a point each second. Minus turns the other way.",

"param.stars.density": "Share of LEDs that are stars. 0.05 = a few, 0.8 = a full sky.",
"param.stars.speed": "Pulses a second of each star: 0.1 = one slow rise and fade in 10 s.",

"param.glitter.density": "Share of LEDs that sparkle.",
"param.glitter.speed": "Flashes a second of each sparkling LED.",

"param.breathe.spread": "0 = the whole garland breathes together; higher = the breath runs across as a wave.",
"param.breathe.speed": "Breaths a second: 0.1 = one breath in 10 s.",

"param.storm.speed": "Lightning strikes a second, on average, at random moments and places.\nExample: wind speed drives it.",
"param.storm.fade": "How long a flash takes to die away, in seconds.",

"param.rain.count": "Number of columns in which drops fall.",
"param.rain.density": "Drops under each other in one column: 1 = sparse, 4 = heavy rain.",
"param.rain.speed": "Falling speed. Example: rain rate sensor drives speed and density.",
"param.rain.tail": "Length of the streak behind a drop, as a share of the gap between drops: 0.1 = dots, 0.8 = long lines.",


"param.scanner.width": "Width of the beam: 0.03 = a thin line, 0.5 = a wide soft band.",
"param.scanner.angle": "Direction of the sweep, in turns: 0 = an upright beam going left and right, 0.25 = a level beam going up and down.",
"param.scanner.speed": "Sweeps there and back a second: 0.1 = once in 10 s.",

"param.helix.turns": "Number of turns of the strands over the height.",
"param.helix.width": "Thickness of a strand.",
"param.helix.amp": "How far the strands swing to the sides: 1 = to the edges.",
"param.helix.speed": "How fast the helix turns. Minus: the other way.",
"param.helix.strands": "2 or 3 strands.",
"param.helix.rungs": "White steps between the two strands, like a DNA ladder. 0 = none. Only with 2 strands.",
"param.helix.glow": "Soft colour behind the strands. 0 = black.",

"param.checker.count": "Number of squares across the width.",
"param.checker.speed": "Colour changes a second (the two kinds of squares swap colours). Minus: the other way.",

"param.radar.speed": "Turns of the beam a second: 0.1 = one turn in 10 s.",
"param.radar.tail": "Length of the afterglow, as a share of a circle: 0.1 = a thin needle, 1 = the whole circle.",

"param.pulse.speed": "Heartbeats a second: 1 = 60 beats a minute.\nExample: a heart rate sensor, 40 to 180 bpm to 0.67 to 3.",
"param.pulse.spread": "0 = the whole garland beats at once; higher = each beat runs outwards from the lower middle.",
"param.pulse.beats": "0 = the colour follows the strength of the beat; 1 = every beat has a new colour.",

"param.kaleidoscope.mirrors": "Number of mirrors: the picture repeats that many times round the centre.",
"param.kaleidoscope.detail": "Fineness of the figures: 1 = big shapes, 8 = small ones.",
"param.kaleidoscope.speed": "How fast the figures change and turn. Minus: backwards.",

"param.mandala.mirrors": "Number of petals.",
"param.mandala.width": "Thickness of the lines.",
"param.mandala.speed": "How fast the flower turns and morphs. Minus: the other way.",
"param.mandala.inner": "Extra speed of the inner flower only. 0 = it moves with the rest; minus turns it against.",
"param.mandala.core": "Brightness of the inner flower: 0 = hidden.",
"param.mandala.size": "Size of the whole flower: 0.6 = small, 1.5 = beyond the edges. Push it with a sensor for a flower that breathes on a jump.",

"param.tunnel.mirrors": "Corners of the tunnel: 1 = round, 4 = square, 6 = hexagon.",
"param.tunnel.rings": "Number of rings seen at once.",
"param.tunnel.speed": "How fast you fly: plus = rings come outwards towards you, minus = away into the tunnel.",
"param.tunnel.trail": "Length of the glow behind each ring: 0.1 = thin rings, 1 = filled to the next one.",

"param.balls.count": "Number of balls.",
"param.balls.radius": "Size of a ball, as a share of the height (each ball is a bit bigger or smaller).",
"param.balls.speed": "Speed in heights of the garland a second. \"Never stop\" brings balls back to it.",
"param.balls.gravity": "Pull downwards. 0 = they float like billiard balls, high = they drop and bounce.",
"param.balls.wind": "Push to the side: minus = left, plus = right.",
"param.balls.bounce": "Share of the speed kept after a hit: 1 = no loss, 0.5 = dull thuds.",
"param.balls.keep_speed": "How quickly a ball returns to \"Speed\". 0 = never: balls can slow down and lie still (with gravity they jump again by themselves).",
"param.balls.trail_s": "Seconds a trail stays behind a ball. 0 = none.",
"param.balls.on_hit": "When two balls collide: \"none\" = nothing, \"spark\" = a short light ring, \"swap\" = they exchange colours.",

"param.snow.count": "Number of flakes.",
"param.snow.size": "Size of a flake, as a share of the height.",
"param.snow.speed": "Falling speed in heights a second: 0.16 = from top to bottom in about 6 s.",
"param.snow.wind": "Flakes drift to the left (minus) or right (plus).\nExample: wind speed sensor.",
"param.snow.pile": "How fast snow piles up at the bottom. 0 = no drift.",
"param.snow.melt": "How fast the drift melts. 0 = it stays (up to about half the height).",

"param.fireworks.rate": "Rockets a second: 0.1 = one in 10 s.",
"param.fireworks.sparks": "Number of sparks in one burst.",
"param.fireworks.power": "How far the sparks fly.",
"param.fireworks.gravity": "How fast the sparks sink.",
"param.fireworks.size": "Size of one spark.",
"param.fireworks.trail": "Seconds the trail of a spark glows.",

"param.meteors.count": "Number of meteors on the way.",
"param.meteors.speed": "Speed in heights a second.",
"param.meteors.angle": "Direction, in turns: 0 = straight down, 0.25 = to the right, 0.5 = up, 0.75 = to the left.",
"param.meteors.tail": "Length of the tail, as a share of the height.",
"param.meteors.size": "Thickness of a meteor.",

"param.fireflies.count": "Number of fireflies.",
"param.fireflies.size": "Size of one light.",
"param.fireflies.speed": "How fast they wander. 0 = they stay in place.",
"param.fireflies.blink": "Blinks a second of each firefly.",
"param.fireflies.sync": "0 = each blinks on its own; 1 = they soon fall into one common rhythm.",

"param.confetti.count": "Number of spots at once.",
"param.confetti.size": "Size of a spot.",
"param.confetti.speed": "How fast a spot swells and fades: 0.2 = one life in 5 s.",

"param.water.rate": "Drops that fall a second.\nExample: rain rate sensor.",
"param.water.speed": "How fast the rings spread on the water.",
"param.water.calm": "How many seconds the waves last before the water is calm again.",
"param.water.size": "Size of a drop: bigger drops make broader rings.",
"param.water.contrast": "Strength of the waves in the picture.",
"param.water.glow": "Light of the calm water. 0 = dark until a drop falls.",

"param.lava.count": "Number of blobs of lava.",
"param.lava.size": "Size of the blobs.",
"param.lava.speed": "How fast they rise and sink.",
"param.lava.soft": "0 = sharp edges, 1 = soft glowing clouds.",
"param.lava.glow": "Colour of the liquid around the blobs. 0 = black.",

"param.fire.fuel": "How much burns at the bottom: low = a few weak flames, 1.5 = a roaring fire.",
"param.fire.height": "How high the flames rise.",
"param.fire.speed": "Speed of the flames.",
"param.fire.wind": "Leans the flames to the left (minus) or right (plus).",
"param.fire.embers": "Sparks a second that fly up.",

"param.aurora.curtains": "Number of curtains of light, one above the other.",
"param.aurora.speed": "How fast the curtains wave.",
"param.aurora.wind": "Sideways drift of the curtains: minus = left, plus = right.",
"param.aurora.height": "How tall the light of a curtain is.",
"param.aurora.rays": "Thin upright rays: 0 = smooth curtains, 5 = many narrow rays.",

"param.sparks.order": "\"Sparks\": lights that come and go as set below.\n\"Fill up\": lights stay on one after another until the tree glows, then leave one by one.\n\"Stars at dusk\": stars come out one by one, the bright ones first, and set again.\n\"Rain drops\": a spark that also spreads to the LEDs next to it.",
"param.sparks.born": "\"Anywhere\": every LED has the same chance, clumps and holes happen.\n\"Never side by side\": they spread evenly; this limits how many fit (about a fifth of the LEDs).\n\"In flocks\": they crowd in spots that drift about.\n\"Round a moving height\": a band that travels up and down.",
"param.sparks.rhythm": "\"Swell and die\": each spark has its own life.\n\"New sets\": another random set at once, several times a second if you like.\n\"Own clocks\": the same LEDs flash again and again; their beats are random, spread by the golden ratio (never clump), or slowly fall into step and drift apart.",
"param.sparks.strength": "\"Equal\": all as bright.\n\"Spread\": from a quarter to full.\n\"Rare bright\": many weak ones, now and then a very strong one.",
"param.sparks.crowd": "\"Steady\": about the same number all the time.\n\"Slow wave\": from a few up to the set share and back, over one cycle.",
"param.sparks.tint": "Which colour of the palette a spark gets: \"each its own\" at random; \"by height\" from the bottom of the palette to the top; \"by strength\" weak ones from its start, bright ones from its end.",
"param.sparks.density": "How many LEDs are lit at once: 0.12 = about one in eight.\nExample: power use of the house 0 to 3 kW to 0.02 to 0.4.",
"param.sparks.cycle": "Seconds of one whole cycle: filling and emptying, a night of stars, a wave of the number, or falling into step and drifting apart.",
"param.sparks.rise": "Seconds a spark takes to reach full brightness. Short = it pops up, long = it swells softly.",
"param.sparks.fall": "Seconds a spark takes to go out.",
"param.sparks.uneven": "0 = all sparks live equally long; 1 = from half to twice the set times.",
"param.sparks.rate": "New sets, or flashes of each LED, a second.",
"param.sparks.length": "Which part of its beat an LED with its own clock is lit: 0.1 = a short blink, 1 = it glows all the time, swelling and dimming.",
"param.sparks.twinkle": "Flicker of a lit spark: 0 = steady, 1 = it winks down to dark.",
"param.sparks.spread": "How brightly a drop lights the two LEDs next to it, a moment later. 0 = not at all.",
"param.sparks.flock": "Size of a flock, as a share of the height.",
"param.sparks.band": "How wide the band of sparks is, as a share of the height.",
"param.sparks.drift": "How fast the flocks drift or the band travels. 0 = they stand.",
"param.sparks.follow": "0 = sparks take no notice of the layer below; 1 = they appear mostly where it is bright (before its base brightness is applied). Needs a layer below with a pattern.\nExample: sparks on the crests of Ripples.",

"param.readings.size": "The size of a star or the wavelength of the sources.",
"param.readings.speed": "How fast the light flows, pulses or the waves run; stronger readings move faster.",
"param.readings.glow": "Faint light in the empty part of a column, so its place is seen at a low value.",
"param.readings.value_colour": "0 = every reading has its own colour (by its order); 1 = the colour shows the value, from the start of the palette (weak) to its end (strong).",
"param.readings.flicker": "Weak readings flicker like a bad connection, strong ones stay steady. Stars only.\nExample: Wi-Fi or battery levels.",
"param.readings.sharp": "Stars become small and bright points instead of soft glows. Stars only.",
"param.readings.look": "\"Stars\": spots at the places you set, bigger and brighter with the value.\n\"Waves\": rings from those places; stronger reaches farther."
};
