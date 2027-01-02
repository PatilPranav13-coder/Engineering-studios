export function analysisMessage(raw: string) {
  const cleaned = raw
    .replace(
      /^(?:Error: )?(?:Error invoking remote method '[^']+':\s*)?(?:Error: )?/i,
      "",
    )
    .trim();
  if (!/^Error/i.test(raw) && !raw.includes("invoking remote method"))
    return { text: raw };
  const method = raw.match(/invoking remote method '([^']+)'/i)?.[1];
  if (
    method &&
    method !== "study" &&
    !/ENOSPC|permission denied|EACCES|EPERM/i.test(cleaned)
  ) {
    const text = /save|write|export/.test(method)
      ? "Could not save the file. Check that you can write to this folder, or choose another location."
      : /open|import|geometry/.test(method)
        ? "Could not open this file. Check its format, size and permissions, then try again."
        : "The desktop operation did not finish. Try again or restart the app.";
    return { text, details: raw };
  }
  const rules: [RegExp, string][] = [
    [
      /runtime is missing|no module named|cannot open shared object|dlopen|ENOENT|DLL load|failed to start|importerror/i,
      "The local solver could not start. Reinstall the full desktop package. If you run from source, run npm run setup:analysis and restart.",
    ],
    [
      /timed out|too fine|coarser mesh|degrees of freedom|too much area|use larger elements|out of memory|memoryerror/i,
      "This mesh needs more resources than are available. Increase Size (mm) or remove a local refinement, then try again.",
    ],
    [
      /singular|rigid body|restraint|equilibrium|insufficient support/i,
      "The part may be free to move. Check the fixed faces and make sure the solid is connected, then solve again.",
    ],
    [
      /geometry changed|face signature|face index/i,
      "The part has changed. Generate the mesh again and check the selected faces.",
    ],
    [
      /EACCES|EPERM|permission denied/i,
      "The app could not access a file. Choose a writable folder and check that the file is not open in another program.",
    ],
    [
      /ENOSPC|no space left/i,
      "There is not enough disk space. Free some space and try again.",
    ],
    [
      /malformed|traceback|TypeError|ReferenceError|^\w+Error:|^spawn |invoking remote method/i,
      "The calculation stopped before returning results. Check your setup and try again.",
    ],
  ];
  const match = rules.find(([pattern]) => pattern.test(cleaned));
  const text =
    match?.[1] ??
    (/^[A-Z][^\n]{1,230}[.!]$/.test(cleaned) &&
    !cleaned.includes("invoking remote method")
      ? cleaned
      : "The operation could not finish. Check the study settings and try again.");
  return { text, details: raw };
}
