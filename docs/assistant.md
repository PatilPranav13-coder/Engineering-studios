# Design assistant

Open **Assistant** in the title bar, or press **Ctrl+Shift+J** on Windows and **Command+Shift+J** on macOS. The standard modelling tools remain available without using the assistant. The default language model runs on this computer, on the CPU, only when you ask for a preview. No sign-in or network connection is required.

## Try a drone

To inspect the result directly, use **File → Open** and choose [Kestrel 185.estudio](../examples/Kestrel%20185.estudio). The sample includes the revised wheelbase, 185 mm propellers, 150 g additional payload assumption, 5 N thrust assumption per motor and a separate 12 N arm load case. Press **F6** to inspect or rerun it. See [the saved report](../examples/Kestrel%20185%20arm.txt) for face assignments, mesh quality and results.

1. Choose **New design** and click **Quadcopter** to fill in the example. Choose **Build preview**.
2. Inspect the proposed wheelbase, propeller diameter and blade count. Turn on **Sweeps** and choose **Top** to see the four rotor envelopes. The example uses a 280 mm diagonal motor spacing and 5 inch propellers. Neighbouring motor centres are about 198 mm apart, leaving a nominal 70.99 mm gap.
3. Click **Refine preview**. Enter the following instructions on separate lines and build again.

```
Set wheelbase to 250 mm
Set propeller diameter to 185 mm
Check 150 g payload with 5 N thrust per motor
```

The rotor sweeps now overlap. The load estimate uses the mass of visible bodies at their assigned effective densities and adds the stated payload. It assumes level rotors, centred loading and equal static thrust. It does not compute flight time, handling, dynamic loads, propeller flex, electrical limits or the effect of mounting an off-centre payload. The reported centre of mass covers the actual model only.

4. Refine again with these two lines.

```
Optimize rotor clearance to 15 mm
Prepare a motor arm study with 12 N
```

This increases the wheelbase to 282.85 mm, rounding upwards to preserve the requested minimum. The scan checks the visible solids and rotor envelopes at the current pose. It can take time to complete. The assistant prepares a local arm mesh and locates the root and four bore walls. It assumes an aluminium arm, a fixed root and 12 N total distributed over the bores along local Z. The assigned material for this study is independent of the illustrative assembly densities.

5. Open the new project. Press **D** to inspect the generated sheet, **F6** to review the [structural setup](analysis.md) and solve, or **J** to inspect the joints. Save the project to retain the work. For a different layup, material, constraint or load, change the setup before relying on any results. This simplified model has no flight or manufacturing validation.

![Kestrel preview with rotor sweeps](assistant.png)

## Prepare a simulation

On a Kestrel project select **Edit project → Simulation lab**. The three instructions prepare a 1.5 W cooling study, three vibration modes and a buckling case with 100 N reference compression. Preview shows the assumptions. Apply and open **F6** to inspect the settings and run each study. Replace the wattage, number of modes or reference force in the prompt as needed. See the [simulation guide](physics.md).

## Other examples

| Mode | Instruction | Result |
|---|---|---|
| New | Make a red 60 x 40 x 8 mm box | Width, depth and height |
| New | A bracket 60 mm wide, 50 mm high, 4 mm thick with 6 mm holes | Editable angle, two bores and linked wall thickness |
| New | Tube with outer diameter 40 mm and bore 15 mm length 150 mm | Two cylinders and a subtraction |
| New | Design a 3:1 gearbox with module 2 | Two meshed gears, shafts and motion links |
| New | Design a four-cylinder engine with 2 litres displacement and stroke 86 mm | Calculated bore, cut block and four simplified pistons |
| New | City bus with 40 seats, 300 km range and 12 tonnes gross weight | Seat and battery envelopes, wheels, floor, pillars and roof |
| New | Plot z = 4*sin(x)*cos(y) from -6 to 6 | Editable mathematical surface |
| Edit | Add a cylinder diameter 12 mm height 20 mm at (0, 0, 8) | Placed solid |
| Edit | Rotate 45 degrees around Z | Relative rotation of the selected part |
| Edit | Set wheelbase to 300 mm | Updates related dimensions and positions |
| Edit | Generate a bill of materials | Adds a parts list sheet |

Engine and bus examples illustrate packaging only. The bus range and gross weight are targets. The model uses explicit consumption and usable battery assumptions. The engine omits the crankshaft, valve train, combustion, thermal and lubrication models.

## Review and application

Use one to ten instructions with explicit units. MiniLM classifies common requests. The built-in interpreter reads known shapes, numeric values, positions, colours, parameters and operations. It can miss details. Check the **Changes**, **Checks & assumptions** and **Features** sections against your requirements. A recognised assembly may retain default parts. Separate unrelated requests and edit linked geometry through its driving parameters.

New designs open in a separate unsaved tab. **Edit project** uses the active tab and any selected part. **Refine preview** starts from the last proposal. Applying all refinements to the current tab creates one undo step. Close or cancel to discard the proposal. Stopping ignores pending modelling results, which may finish in the background.

## Optional local generative and image assistance

If you already use Ollama, choose **Local Ollama** and select an installed model with [structured output support](https://docs.ollama.com/capabilities/structured-outputs). For a reference image, use a [vision-capable model](https://docs.ollama.com/capabilities/vision) and attach a PNG or JPEG up to 4 MiB. Supply actual dimensions. A single image cannot establish reliable scale, hidden details or tolerances.

The app queries the local model list at 127.0.0.1 port 11434. Building a preview sends the prompt, any selected reference and a bounded description of supported features to that server. In edit mode the description includes up to 80 parameter records and 80 body records with names, selection, kinds, dimensions and transforms. It excludes imported BRep data and file paths. Use a trusted local installation and verify its own privacy settings. Studio does not download Ollama models. Results are restricted to structured design data, validated, rebuilt and shown before application. A live Ollama model was unavailable for this build. The adapter was tested with simulated responses.

For source builds, run `npm run setup:assistant` after installing dependencies. It verifies the [quantized MiniLM model and vocabulary](https://huggingface.co/Xenova/all-MiniLM-L6-v2/tree/751bff37182d3f1213fa05d7196b954e230abad9) and computes the engineering example index. The release contains the model, index and [ONNX Runtime Web](https://onnxruntime.ai/docs/tutorials/web/env-flags-and-session-options.html) files.
