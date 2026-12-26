// Race-week fuel plan. Any one option per meal plus the right number of snacks
// lands within about 7% of the day's carb target (the app works out how many
// snacks, and scales portions for other body weights). Targets are per kg of body weight so they scale to
// whoever's profile is open; meal options show approximate carbs (C) and
// protein (P) for a ~70 kg athlete - scale portions up or down to hit the day.
// Based on standard sports-nutrition guidance for a ~75 min high-intensity race:
// a 24-36 h carbohydrate fuel-up (7-8 g/kg the day before), 1-4 g/kg 1-4 h
// before the start, 5-7 ml/kg of fluid ~4 h out, sodium to help hold it.
const FUEL_PLAN = {
  days: [
    // "dynamic": carbs, fluid, electrolytes and meals follow that day's session (rest vs training)
    { offset: -6, dynamic: true, title: "Normal training week",
      focus: "Normal training fuel. Don't start cutting anything this week - the goal is to arrive full, not light." },
    { offset: -5, dynamic: true, title: "Normal training week",
      focus: "Protein at every meal, plenty of fruit and veg while fibre is still on the menu." },
    { offset: -4, dynamic: true, title: "Normal training week",
      focus: "Eat around the session: carbs before, carbs and protein within an hour after." },
    { offset: -3, dynamic: true, title: "Alcohol stops",
      focus: "No alcohol from today. If you're trying beetroot juice, today's the first shot." },
    { offset: -2, title: "Fuel-up starts", carbs: 6, protein: 1.7, fluid: "3.0-3.5 L", fluidNote: "spread through the day", electrolytes: "1 serving", electrolytesNote: "with lunch", fibre: "Start cutting back at dinner", mealSet: "load",
      focus: "Carbs step up. Swap wholegrain for white rice, pasta and bread from dinner onwards so your gut is quiet by race day." },
    { offset: -1, title: "Fuel-up day", carbs: 8, protein: 1.6, fluid: "3.0-3.5 L", fluidNote: "spread out - ease off 2 h before bed", electrolytes: "2 servings", electrolytesNote: "lunch + dinner", fibre: "Low - no beans, lentils, big salads", mealSet: "fuelup",
      focus: "The big day. Biggest carb meal at LUNCH, a normal-sized familiar dinner by ~7pm. Keep fat low so there's room for carbs. Expect the scale to be up 1-2 kg tomorrow - that's stored carbs and water, exactly the point. Coffee in the morning is fine; none after ~2pm." },
    { offset: 0, title: "Race day", race: true, carbs: 0, protein: 0, fluid: "~1 L before the start", fluidNote: "see the timeline", electrolytes: "2 servings", electrolytesNote: "pre-race drink + after", fibre: "Low", mealSet: "race",
      focus: "Nothing new today. Every food, drink, gel and caffeine dose should be something you've used before a hard session." },
    { offset: 1, title: "Recovery", carbs: 5, protein: 2.0, fluid: "3.0 L", fluidNote: "through the day", electrolytes: "1 serving", electrolytesNote: "in the morning", fibre: "Normal", mealSet: "recovery",
      focus: "Refill and repair: protein at every meal, carbs back to normal, an easy walk. A drink or two is fine now if you want one." },
  ],

  meals: {
    training: {
      Breakfast: [
        { text: "3 Weetabix, 300 ml milk, banana + 2 eggs on toast", c: 97, p: 34 },
        { text: "Porridge (60 g oats, 300 ml milk), banana, honey, scoop of whey stirred in", c: 93, p: 40 },
        { text: "2 slices toast, 3 scrambled eggs, banana, 300 ml orange juice", c: 87, p: 27 },
      ],
      Lunch: [
        { text: "Chicken and rice bowl: 250 g cooked white rice, 150 g chicken, veg", c: 72, p: 50 },
        { text: "2 chicken or tuna wraps with salad + a Greek yoghurt", c: 74, p: 45 },
        { text: "Jacket potato, tin of tuna, sweetcorn, side salad", c: 73, p: 30 },
      ],
      Dinner: [
        { text: "Salmon, 300 g boiled potatoes, green veg, slice of bread + a low-fat yoghurt", c: 84, p: 40 },
        { text: "Chilli con carne (5% mince) with 250 g cooked rice", c: 82, p: 33 },
        { text: "Chicken stir-fry with 300 g cooked noodles", c: 83, p: 45 },
      ],
      Snacks: [
        { text: "Greek yoghurt 200 g, honey, berries", c: 30, p: 20 },
        { text: "Banana + 2 rice cakes with peanut butter", c: 40, p: 6 },
        { text: "Malt loaf, 2 slices", c: 42, p: 5 },
        { text: "Protein shake, banana + a rice cake", c: 34, p: 26 },
      ],
    },
    rest: {
      Breakfast: [
        { text: "3-egg omelette, 2 slices toast, tomatoes, 200 ml orange juice", c: 60, p: 28 },
        { text: "Greek yoghurt 250 g, 2 Weetabix, half a banana, berries, honey", c: 66, p: 30 },
      ],
      Lunch: [
        { text: "Chicken salad wrap, a piece of fruit + a low-fat yoghurt", c: 65, p: 46 },
        { text: "Leftover chilli with 200 g cooked rice", c: 71, p: 31 },
      ],
      Dinner: [
        { text: "Roast chicken, 330 g potatoes, two veg", c: 68, p: 47 },
        { text: "Salmon, 220 g cooked rice, broccoli", c: 65, p: 33 },
      ],
      Snacks: [
        { text: "Apple, 2 oatcakes + a small piece of cheese", c: 28, p: 9 },
        { text: "Cottage cheese + 6 crackers", c: 28, p: 17 },
        { text: "Protein shake + a banana", c: 28, p: 25 },
      ],
    },
    big: {
      Breakfast: [
        { text: "Porridge (60 g oats, 300 ml milk), banana, honey, scoop of whey + 300 ml orange juice", c: 123, p: 42 },
        { text: "Bagel with jam, 2 scrambled eggs on toast, banana, 200 ml orange juice", c: 119, p: 27 },
      ],
      Lunch: [
        { text: "Chicken and rice bowl: 320 g cooked white rice, 150 g chicken, veg + a low-fat yoghurt", c: 107, p: 57 },
        { text: "2 large chicken or tuna wraps, 40 g pretzels + a piece of fruit", c: 109, p: 42 },
      ],
      Dinner: [
        { text: "300 g cooked pasta, bolognese with 150 g lean mince + a slice of garlic bread", c: 115, p: 48 },
        { text: "Salmon, 330 g cooked rice, green veg + a low-fat yoghurt", c: 113, p: 43 },
      ],
      Snacks: [
        { text: "Greek yoghurt 200 g, honey, berries", c: 30, p: 20 },
        { text: "2 crumpets with jam", c: 50, p: 4 },
        { text: "Banana + 2 rice cakes with peanut butter", c: 40, p: 6 },
        { text: "Malt loaf, 2 slices", c: 42, p: 5 },
      ],
    },
    load: {
      Breakfast: [
        { text: "3 Weetabix, 300 ml milk, banana, honey, 2 boiled eggs + 300 ml orange juice", c: 122, p: 28 },
        { text: "Bagel with jam, 2 boiled eggs, banana, low-fat yoghurt + 300 ml orange juice", c: 122, p: 28 },
      ],
      Lunch: [
        { text: "300 g cooked white rice, 150 g chicken, sweet chilli sauce", c: 104, p: 51 },
        { text: "2 chicken wraps, Greek yoghurt, 50 g pretzels", c: 104, p: 46 },
      ],
      Dinner: [
        { text: "300 g cooked white pasta, tomato sauce, 120 g chicken", c: 100, p: 53 },
        { text: "330 g cooked white rice, salmon, small portion of veg", c: 98, p: 37 },
      ],
      Snacks: [
        { text: "Malt loaf, 2 slices", c: 42, p: 5 },
        { text: "2 crumpets with jam", c: 50, p: 4 },
        { text: "Rice pudding pot", c: 30, p: 5 },
        { text: "500 ml sports drink", c: 30, p: 0 },
      ],
    },
    fuelup: {
      Breakfast: [
        { text: "3 Weetabix, 300 ml milk, banana, 2 tbsp honey + 300 ml orange juice", c: 140, p: 15 },
        { text: "Bagel with jam, banana, low-fat yoghurt with a tbsp of honey + 300 ml orange juice", c: 137, p: 17 },
      ],
      Lunch: [
        { text: "BIGGEST MEAL: 350 g cooked white rice, 150 g chicken, sweet chilli sauce + 500 ml sports drink or squash", c: 140, p: 52 },
        { text: "BIGGEST MEAL: 2 large white wraps with chicken, 50 g pretzels + 500 ml sports drink", c: 136, p: 40 },
      ],
      Dinner: [
        { text: "300 g cooked white pasta, tomato sauce, 100 g chicken, then a rice pudding pot - by ~7pm", c: 130, p: 52 },
        { text: "300 g cooked white rice, white fish or chicken, soy sauce, then a rice pudding pot - by ~7pm", c: 120, p: 40 },
      ],
      Snacks: [
        { text: "Malt loaf, 2 slices", c: 42, p: 5 },
        { text: "Jelly sweets, 50 g", c: 40, p: 3 },
        { text: "Rice pudding pot + tinned peaches", c: 45, p: 5 },
        { text: "3 rice cakes with jam", c: 38, p: 2 },
      ],
    },
    recovery: {
      Breakfast: [
        { text: "3 eggs, 3 slices toast, half a tin of beans, 300 ml orange juice", c: 107, p: 39 },
        { text: "Porridge (60 g oats, 300 ml milk) with whey, banana, honey", c: 93, p: 40 },
      ],
      Lunch: [
        { text: "Chicken and rice bowl: 300 g cooked rice, plenty of veg", c: 90, p: 51 },
        { text: "Large tuna jacket potato, side salad, yoghurt + a piece of fruit", c: 95, p: 41 },
      ],
      Dinner: [
        { text: "Whatever you've been craving - a full plate of carbs with 30-40 g protein in it", c: 90, p: 40 },
      ],
      Snacks: [
        { text: "Greek yoghurt, honey, berries", c: 30, p: 20 },
        { text: "Protein shake + banana", c: 28, p: 25 },
        { text: "Malt loaf, 2 slices", c: 42, p: 5 },
      ],
    },
  },

  // Training-day vs rest-day values for the "dynamic" days above.
  dynamic: {
    training: { carbs: 5, protein: 2.0, fluid: "3.0 L", fluidNote: "+0.5 L per hour of training", electrolytes: "Optional", electrolytesNote: "1 serving after the session if you sweat heavily", fibre: "Normal", mealSet: "training" },
    rest: { carbs: 4, protein: 2.0, fluid: "2.5-3.0 L", fluidNote: "through the day", electrolytes: "None", electrolytesNote: "not needed on a rest day", fibre: "Normal - plenty of veg", mealSet: "rest" },
  },

  // Every day outside race week. The type of day comes from that day's session.
  everyday: {
    rest: { off: "Rest", title: "Rest day", carbs: 4, protein: 2.0, fluid: "2.5-3.0 L", fluidNote: "through the day", when: "Four meals or snacks", whenNote: "35 g protein in each", mealSet: "rest",
      focus: "This is when muscle is repaired, so keep the protein as high as on a training day. A little less rice, pasta and bread is enough of a change." },
    normal: { off: "Train", title: "Training day", carbs: 5, protein: 2.0, fluid: "3.0 L", fluidNote: "+0.5 L per hour of training", when: "Within an hour after", whenNote: "35 g protein + carbs", mealSet: "training",
      focus: "Eat around the session: carbs 2-3 hours before, then protein and carbs within an hour after. Don't train hard on empty - a banana or toast and jam an hour before is enough." },
    big: { off: "Big", title: "Big day", carbs: 6.5, protein: 2.0, fluid: "3.0-3.5 L", fluidNote: "+0.5 L per hour of training", when: "Full meal within an hour", whenNote: "35-40 g protein, 80 g carbs", mealSet: "big",
      focus: "A simulation, a hard run or a long one. These are the days that cost you weight if you under-eat, so add food before, straight after and at dinner." },
  },
  bigTomorrow: "Tomorrow is a big day: have an extra fist of rice, pasta or potatoes tonight.",
  keepMuscle: [
    "Protein: about 2 g per kg of body weight a day, split over four meals or snacks of 30-40 g. Your menus already add up to that.",
    "Weigh yourself 2-3 mornings a week before breakfast, and use the average. One reading means very little.",
    "Down more than 0.5 kg over two weeks, outside race week? Add one snack and a bigger portion of rice, pasta or potatoes at dinner every day, then check again two weeks later.",
    "Don't cut fat to make room for carbs on normal days: eggs, oily fish, nuts and olive oil are easy calories when you're running more.",
    "Creatine, 3-5 g a day, helps you hold strength and size. It adds about 1 kg of water, so don't start it in a race week.",
  ],

  // Per-event changes to the days above, by race kind and offset.
  byKind: {
    metrix: {
      "-2": { carbs: 5, title: "Eat normally, slightly more carbs", focus: "METRIX is a B-race, so no full carb load. Add an extra portion of rice, pasta or bread to lunch and dinner." },
      "-1": { carbs: 6.5, title: "Top-up day", focus: "A bigger carb lunch and a normal, familiar dinner by ~7pm. Easy on fibre and fat." },
    },
    half: {
      "-3": { title: "Gels bought, alcohol stops", focus: "No alcohol from today. Check you have the exact gels you trained with: 3 to use and 1 spare." },
      "-1": { focus: "The big day. This is the longest race you've done, so full stores matter more than for HYROX. Biggest carb meal at LUNCH, a normal-sized familiar dinner by ~7pm. Keep fat low. Expect the scale to be up 1-2 kg - that's stored carbs and water." },
      "0": { focus: "Nothing new today. Same breakfast, shoes and gels as your 17.5 km rehearsal on 2 May." },
    },
  },
  halfPractice: [
    "From the 13 km run on 11 April, take a gel every 25 min on every long run marked \"Fuel practice\".",
    "Three gels in a 1:45 race is about 43 g of carbs an hour, inside the 30-60 g recommended. If your stomach complains in practice, drop the last one.",
    "Rehearse the whole morning on Sunday 2 May: wake-up time, breakfast, warm-up, gels.",
  ],

  // Start-time variants: early = before 10:00, late = 13:00-16:59, evening = 17:00 or later, mid = in between.
  earlyStartNote: "Early start tomorrow: dinner is your last big meal - make it as big as lunch, finish by ~7pm, and have a small carb snack before bed (rice pudding, or toast and jam). Set an alarm for breakfast 2.5 h before your start.",

  // Race day timeline, minutes relative to the start (negative = before).
  // "variants" limits an item to early / mid / late / evening starts; no variants = always shown.
  raceTimeline: [
    { at: -390, variants: ["late"], title: "Breakfast", detail: "A normal carb-rich breakfast and a big glass of water. You'll eat again 3-4 h before the start.",
      options: [
        { text: "3 Weetabix, 300 ml milk, banana, honey", c: 95, p: 15 },
        { text: "2 slices toast with jam, 2 eggs, 300 ml orange juice", c: 73, p: 21 },
      ] },
    { at: -210, variants: ["late"], title: "Pre-race lunch + first drink", detail: "~2 g/kg carbs, 20-25 g protein, low fat and fibre. With it: 5-7 ml/kg of fluid (≈400-500 ml) containing 1 electrolyte serving.",
      options: [
        { text: "300 g cooked white rice, 100 g chicken, banana, 300 ml orange juice", c: 136, p: 36 },
        { text: "300 g cooked white pasta, tomato sauce, 100 g chicken, banana, 300 ml orange juice", c: 141, p: 48 },
        { text: "2 bagels with jam, an apple + a rice pudding pot", c: 145, p: 20 },
      ] },
    { at: -630, variants: ["evening"], title: "Breakfast", detail: "A normal carb-rich breakfast and a big glass of water. It's a long day, so don't rush it.",
      options: [
        { text: "3 Weetabix, 300 ml milk, banana, honey", c: 95, p: 15 },
        { text: "2 slices toast with jam, 2 eggs, 300 ml orange juice", c: 73, p: 21 },
      ] },
    { at: -390, variants: ["evening"], title: "Main meal (lunch)", detail: "Your biggest meal today: ~2 g/kg carbs, 20-25 g protein, low fat and fibre. Then stay off your feet.",
      options: [
        { text: "300 g cooked white rice, 100 g chicken, banana, 300 ml orange juice", c: 136, p: 36 },
        { text: "300 g cooked white pasta, tomato sauce, 100 g chicken, banana, 300 ml orange juice", c: 141, p: 48 },
      ] },
    { at: -180, variants: ["evening"], title: "Pre-race snack + first drink", detail: "~1 g/kg carbs, very low fat and fibre. With it: 5-7 ml/kg of fluid (≈400-500 ml) containing 1 electrolyte serving.",
      options: [
        { text: "Bagel with jam + banana", c: 85, p: 10 },
        { text: "2 slices white toast with honey + a rice pudding pot", c: 80, p: 10 },
      ] },
    { at: -225, variants: ["mid"], title: "Pre-race meal + first drink", detail: "~2 g/kg carbs, 20-25 g protein, low fat and fibre. With it: 5-7 ml/kg of fluid (≈400-500 ml) containing 1 electrolyte serving.",
      options: [
        { text: "3 Weetabix, 250 ml milk, banana, honey + 2 slices toast with jam", c: 139, p: 23 },
        { text: "Bagel with jam, banana, 300 ml orange juice, rice pudding pot", c: 137, p: 14 },
      ] },
    { at: -180, variants: ["early"], title: "Get up", detail: "Up 3 h before the start. 300 ml water straight away to wake the gut up." },
    { at: -150, variants: ["early"], title: "Breakfast + first drink", detail: "Smaller than usual: ~1-1.5 g/kg carbs, a little protein, very low fat and fibre - last night's dinner did the heavy lifting. With it: 400-500 ml containing 1 electrolyte serving.",
      options: [
        { text: "2 slices white toast with jam, banana, 300 ml orange juice", c: 98, p: 8 },
        { text: "Bagel with honey + banana", c: 87, p: 10 },
        { text: "Porridge (50 g oats, milk), honey, banana - if your gut is used to it", c: 87, p: 14 },
      ] },
    { at: -150, title: "Beetroot shot (optional)", detail: "Only if you've used it in training." },
    { at: -120, title: "Check your urine", detail: "Still dark? Another 250 ml with a pinch of salt or half an electrolyte serving. Pale already? Just sip." },
    { at: -60, variants: ["evening"], title: "Caffeine (optional)", detail: "Up to ~3 mg/kg, about 210 mg at 71 kg. This late it will cost you sleep, so half that is a fair trade. Only if you normally have caffeine before hard sessions." },
    { at: -60, variants: ["early", "mid", "late"], title: "Caffeine (optional)", detail: "~3 mg/kg - about 210 mg at 71 kg, roughly two strong coffees or one 200 mg tablet. Only if you normally have caffeine before hard sessions." },
    { at: -45, title: "Last proper drink", detail: "Stop big gulps now so you're not looking for a toilet once you start. Sips only from here." },
    { at: -35, kinds: ["hyrox"], title: "Start the race-day warm-up", detail: "15 min - on the Mobility tab." },
    { at: -35, kinds: ["metrix"], title: "Start the race-day warm-up", detail: "15 min - on the Mobility tab. Do the short pick-ups on whichever machine you start on." },
    { at: -25, kinds: ["half"], title: "Start the warm-up", detail: "Only about 10 min: easy jog, leg swings, 3 x 20 s strides. Save your legs - km 1-3 finish the job." },
    { at: -20, title: "Quick carbs", detail: "20-30 g: a gel, a banana, or a handful of jelly sweets, with a few sips of water. Don't skip this on an early start." },
    { at: 0, kinds: ["hyrox"], title: "Start", detail: "During the race: a few sips of water at the water point is plenty. Optional gel (~25 g) before Run 5 - only if you've tested it in training." },
    { at: 0, kinds: ["metrix"], title: "First station", detail: "Five 10-minute stations with 4 minutes between. Sip water or sports drink in every break, about 100-150 ml each time." },
    { at: 24, kinds: ["metrix"], title: "Top-up (optional)", detail: "In the break after station 2: a gel or a few jelly sweets (~20-25 g carbs) - only if you've tested it in training." },
    { at: 0, kinds: ["half"], title: "Start", detail: "Km 1-3 easy. Take a few sips at the water stations - walk two steps if it helps you actually drink it." },
    { at: 25, kinds: ["half"], title: "Gel 1", detail: "~25 g carbs with water, around km 5. Take it on time, not when you feel you need it." },
    { at: 50, kinds: ["half"], title: "Gel 2", detail: "~25 g carbs with water, around km 10. If you use caffeine gels and have tested them, this is the one." },
    { at: 75, kinds: ["half"], title: "Gel 3", detail: "~25 g carbs with water, around km 15. Skip it only if it upset your stomach in practice." },
    { at: 90, kinds: ["half"], title: "Last sips", detail: "Around km 18: a mouthful of water or sports drink, then race home." },
    { at: 135, kinds: ["half"], title: "Recovery window", detail: "Within 30-60 min of finishing: ~1-1.2 g/kg carbs (≈75-85 g) + 30-40 g protein + 500 ml with an electrolyte serving. Keep walking for 10 min first. Then a normal meal." },
    { at: 95, kinds: ["metrix"], title: "Recovery window", detail: "~1-1.2 g/kg carbs (≈75-85 g) + 30-40 g protein + 500 ml with an electrolyte serving. Glasgow is 15 days away, so recovery starts now." },
    { at: 105, kinds: ["hyrox"], title: "Recovery window", detail: "Within an hour of finishing: ~1-1.2 g/kg carbs (≈75-85 g) + 30-40 g protein + 500 ml with an electrolyte serving. Keep sipping to ~1.5 L over the next 2-3 h, then a normal meal." },
  ],

  supplements: [
    { name: "Creatine monohydrate", how: "3-5 g a day. Keep taking it through race week if you already do. Don't start it this week - it adds water weight and can upset your stomach." },
    { name: "Caffeine", how: "About 3 mg/kg, 45-60 min before the start, only if you use it before hard training. More isn't better." },
    { name: "Electrolytes", how: "Sachets or tabs with roughly 500-1,000 mg sodium per serving: lunch on D-2, lunch and dinner on D-1, with the pre-race drink, and after the race. Skip the extra sodium if a doctor has told you to limit salt." },
    { name: "Beetroot juice (optional)", how: "One concentrated shot a day from D-3, and one 2-3 h before the start - only if you've tried it in training. It can upset the stomach and turns urine pink." },
    { name: "Not this week", how: "Anything new: new gels, pre-workouts, sodium bicarbonate, high-dose vitamins. Race week is for things you already know work." },
  ],

  rules: [
    "Nothing new on race day.",
    "Pale-straw urine means you're hydrated. Clear all day means you're overdoing it and diluting your sodium.",
    "On D-1 the biggest carb meal is lunch, not dinner.",
    "Scale up 1-2 kg on race morning is stored carbs and water. That's the fuel-up working.",
    "The race-day timeline changes with your start time: early waves get a smaller breakfast 2.5 h out, afternoon waves get breakfast plus a pre-race lunch.",
    "General guidance scaled to your weight - if you have a medical condition or take medication, check with your GP or a dietitian.",
  ],
};

(window.HYROX_FILES = window.HYROX_FILES || {})['fuel-data'] = 'v14'; /* end hyrox v14 */
