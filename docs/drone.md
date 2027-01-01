# Design review · Kestrel X4

Choose **File → Quadcopter example** to open a new editable project. You can also open [Kestrel X4.estudio](../examples/Kestrel%20X4.estudio) and press **A**. The [STEP model](../examples/Kestrel%20X4.step) contains the solid shapes for exchange. It loses the parameter formulas and source relationships.

![Kestrel X4 on the workbench](quad.png)

## Try a design change

1. Leave **Show swept discs** enabled in **Assembly**. The wheelbase is the diagonal distance between motor centres. On this square frame, adjacent centres are 250 / √2 ≈ 176.777 mm apart. The nominal 140 mm propellers leave **36.777 mm** between adjacent discs.
2. Choose **Check interference** below the gap readout. Scroll in the right panel if necessary. The app checks all visible bodies in their assembled positions. The original layout has no detected volume overlaps.
3. Choose **Edit parameters**. Change `Prop_Diameter` to `185 mm` and apply. The minimum XY gap drops to **−8.223 mm**. Run the interference check again. Four adjacent rotor pairs and four rotor-to-battery pairs now have potential conflicts. The stationary blades alone can miss this problem.
4. Undo. Set `Wheelbase` to `280 mm` with the original 140 mm propellers. The arms lengthen, the motors and propellers move together and the minimum gap grows to **57.990 mm**. Rerun the scan after every design change.
5. Drag **Exploded view** to examine the decks, hardware, motors, battery, skids and electronics. Reset the slider to reassemble. This slider affects only the display. Select a part to edit it. Use **A** to return to the overview.

## Move the propellers

Press **J** or choose **Joints and motion** from Assembly. Use **Play motion** or set travel to 45°. The other three rotors should display −45°, 45° and −45°. The four propellers use revolute joints at the motor axes. Four fixed joints attach their caps. The linked angles represent kinematics only. Actual motor speeds and the aircraft's attitude are outside this model.

**Apply pose** stores the new angles. The assembly view, measurements and visible-body exports then use that pose. Use [joint controls](motion.md) to inspect a single position or sample a range. The supplied version 8 example includes the joints. Existing version 7 projects remain editable with their original geometry.

Choose **Motion study** on the independent rotor to trace a point on the 3D model and export numerical samples. The [motion walkthrough](motion.md#track-a-point-over-time) covers both steady and smooth drive profiles.

## Make your own layout

Start a blank project and use **Insert** to add a frame plate, motor arm, motor, propeller or rounded box. Edit dimensions and placement in Properties. Use the **Group** field to organise parts and toggle group visibility in the tree.

For four identical arms, make one arm and press **Ctrl+D** (Command+D on Mac) to create a linked copy. Set each copy's position and Z rotation independently. A length edit to the source propagates to the copies. Use regular copy and paste for a separate design. Drive placements from parameters for components that need to move together. See [parameter editing](history.md).

The example uses 14 parameters. Try changing `Blade_Count` between 2 and 4 or editing `Pitch_Angle`. The propeller is a simplified loft with varying chord and twist. Opposite pairs have opposite handedness. Deck, arm and motor mounting features are illustrative. The model lacks detailed motor internals, wiring, connector and fastener specifications.

## Share a design review

Choose **File → Drone drawings** for a separate [editable four-sheet project](../examples/Kestrel%20X4%20drawings.estudio). ES-002 dimensions the deck. ES-003 and ES-004 list visible parts. Select **Export all rows · CSV** on either parts page for the entire inventory. Use **D** on your own modified assembly to start its [drawings](drawing.md).

## Test one arm

Use **File → Drone arm study** and choose **Solve static** for the [structural example](analysis.md). The study assigns an illustrative isotropic material separately from the effective density used for assembly mass. It tests the rear right arm in isolation. It does not resolve load paths through the fasteners or decks.

## What the checks establish

- The example uses illustrative effective densities. Its estimated mass is **394.788 g** and centre of mass is approximately **(0, −1.376, 14.595) mm**. Replace assumed densities using **Measure → Part** and verify against measured components. Hidden parts are excluded. Overlapping solids count separately.
- The XY tip gap ignores differences in altitude. The volume scan considers height and approximates a level propeller's sweep with an annulus from a 7 mm hub radius to the outer tip over its full height. This conservative estimate may flag extra conflicts. Tilted propellers receive only static solid checks. Contact without positive volume is excluded. The check omits tolerances, flex and vibration.
- This is a mechanical layout exercise. It provides no evidence of adequate thrust, strength, endurance, flight stability, electrical compatibility or safe operation. Verify the real assembly independently before manufacture or use.
