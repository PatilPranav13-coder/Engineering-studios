import { motionStudy } from "./kinematics.ts";
self.onmessage = ({ data }) => {
  try {
    const result = motionStudy(data.doc, data.stroke, (percent) =>
      self.postMessage({ percent }),
    );
    self.postMessage({ result });
  } catch (e) {
    self.postMessage({ error: (e as Error).message });
  }
};
