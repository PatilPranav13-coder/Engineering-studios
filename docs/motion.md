# Joints and motion

Open **File → Gearbox example**. Choose **Play motion** in the right panel. The orange pinion turns the blue output in the opposite direction. The pale bars on the gear faces mark their angular positions.

![Gearbox at 180 degrees input](gearbox.png)

## Drive and resize the gearbox

1. Pause and enter `180` in **Set travel**. The driven shaft should show −90°. The default pinion has 20 teeth and the driven gear has 40. The speed ratio is −20/40. The sign reverses the direction.
2. Choose **Check pose**. The app checks visible bodies at the preview position. **Apply pose** records the change as one undo step. Save or export after applying the pose. Leaving the panel without applying discards the preview.
3. Open **Parameters**, change **Output_teeth** to `30` and apply. At 180° input the output now turns −120°. The pitch centre distance drops from 60 to 50 mm at 2 mm module. The base, bearing locations, tooth phase and index markers follow their formulas. Check the pose again after resizing.
4. Open a joint in the **Joint tree**. The output shaft is coupled to the input shaft. Choose the driver to move both. Each direction of a stroke takes the selected number of seconds under normal rendering load. Playback slows down on complex scenes and reverses at the limits.

[Editable reducer](../examples/Spur%20reducer.estudio) · [STEP solids](../examples/Spur%20reducer.step)

## Build a mechanism

Start a blank project, add a box and a cylinder, then select the box and Shift-select the cylinder. Press **J** or choose **Assembly → Joints and motion**. Choose **Add**. The parent defines the reference frame. The child is the body that moves.

| Joint | Effect |
| --- | --- |
| Fixed | The child keeps its position and orientation relative to the parent. |
| Revolute | The child turns in degrees about the selected parent axis through the anchor. |
| Slider | The child moves in millimetres along the selected parent axis. |

**Keep placement** captures the current pose as the new zero. **Align origins** sets the two local origins and orientations equal. Both reset limits and remove the motion link. To adjust alignment, expand **Mate frames**. The child pivot meets the parent anchor at zero travel. Set **Parent anchor** to a point in the parent's coordinates and **Child pivot** to the matching point in the child's coordinates. Set relative rotation in degrees, applied about X, Y and then Z. The optional parent height offset adds the source's Height dimension along local Z.

Enter numbers or formulas such as `Centre_distance / 2` in the frame fields. For **Drive**, select an independent joint of the same type or another follower. **Travel ratio** accepts a number or unitless formula. A negative ratio reverses direction. Parent and motion dependency cycles, invalid limits, out-of-range positions and inconsistent parameter bindings are rejected. A child has one parent. Edit its joint to change its placement. Detach the joint to free the part at its last applied pose. Disconnect followers before detaching their driver.

For branches, attach a second body to a moving child. Moving the parent moves all descendants. Copying both endpoints keeps their internal joint. A copied branch with an external driver starts independent at the copied travel. Named component groups in the left panel control organisation and visibility separately.

## Check a range

For the default box and cylinder, use **Slider**, **X** and **Keep placement**. Choose **Create joint**. Expand **Check a range of motion**, keep −25 to 25 mm, choose five positions and start the scan. The two shapes overlap at −25 and −12.5 mm. Click a flagged result to preview that position, then use **Check pose** to see the affected parts.

The scan checks evenly spaced positions including both endpoints. Choose a narrower interval or more samples to inspect tight clearances. A clear result only covers the sampled positions. Intersections between samples, tangencies, manufacturing tolerances, deflection and impacts can be missed. The rotor checks also include conservative swept envelopes for level propellers. Stop cancels pending samples after the current kernel operation.

## Track a point over time

Open **File → Quadcopter example → Joints and motion → Motion study**. Select the rear right rotor. The default point (70, 0, 0) mm in local coordinates lies on its nominal tip circle. The tracked point need not touch the lofted blade surface.

1. Keep the constant profile, 0° to 360°, duration 0.01 s and 240 intervals. Click **Run motion study**. The dashed curve traces the point in the world frame. The orange marker shows the current sample.
2. Drag the time slider or click the chart. Choose speed, acceleration or drive rate. Click a sampled peak to inspect its pose. The overlay draws through other parts. Use the separate interference checks to assess overlap.
3. Select **Smooth start & stop**, change the duration to 1 s and run again. Compare the speed at each end and in the middle. The screenshot below uses this profile.
4. **Export CSV** saves position, velocity, acceleration, angular velocity and angular acceleration in world axes at every sample. **Report** saves the inputs and summary. The display uses m/s and m/s². Report and CSV use mm/s and mm/s². **Preview this pose in Joints** returns to the motion controls. Choose **Apply pose** to keep the position in the project. Study inputs and samples are temporary. Export them before leaving.

![Kestrel rotor motion study](trajectory.png)

[Constant speed report](../examples/Kestrel%20motion.txt) · [CSV history](../examples/Kestrel%20motion.csv)

Drive an independent joint and track its own body, a follower or a rigid descendant. For the reducer, drive the input shaft and track **Output index** at its local origin. An input turn over 1 s moves the index through a half-circle of radius 24 mm in the opposite direction. For a slider use signed endpoint positions in millimetres. Reverse travel is supported.

### Calculation and verification

The study evaluates each pose in a worker and propagates rigid-body derivatives through the joint chain. Other independent joints hold their saved travel. Choose 20 to 2,000 intervals. The study rejects invalid limits, disconnected targets and intervals too coarse to resolve rotation. Peaks are sampled. A trapezoidal integral of speed estimates path length. Increase the interval count to check convergence.

The smooth profile uses normalized time u and travel fraction 10u³ − 15u⁴ + 6u⁵. Velocity and acceleration vanish at both ends. Constant rate excludes start and stop impulses.

The automated tests compare rotor speed with radius times angular speed and acceleration with radius times angular speed squared. At 6,000 rpm and 70 mm radius the reference speed is 43.982 m/s and path length per revolution is 439.823 mm. Further checks cover reverse slider motion, the geared output and finite differences for nested rotations around offset pivots. Actual motor response, thrust and blade flexibility need additional data and experiments.

## Mechanical scope

This is rigid-body kinematics. The tool imposes specified travel and motion ratios. It does not calculate force, torque, contact response, friction, bearing life, gear strength, vibration or flight dynamics. Use the final solid or a linked instance for motion preview. Moving an upstream modelling input can require rebuilding later features. Closed kinematic loops and automatic selection of matching faces remain future work.

**Insert → Spur gear** creates an editable external gear with a 20° pressure angle, 18–80 teeth, module, thickness, bore and a pitch-circle tooth thickness reduction labelled Backlash. The involute portion of each flank uses a fitted Bézier curve. Tips and roots use arcs. The root transition is simplified and omits a generated cutter fillet. The example uses fixed mounting geometry and nominal dimensions. Verify clearances, actual bearing and shaft interfaces, tolerances and load capacity separately before manufacturing.
