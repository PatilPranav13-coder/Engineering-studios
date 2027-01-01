import { Vector3, Quaternion } from "three";
import { views, type View } from "./scene.ts";
export function ViewCube({
  q,
  view,
}: {
  q: Quaternion;
  view: (v: View) => void;
}) {
  const inv = q.clone().invert();
  const axes = [
    new Vector3(1, 0, 0),
    new Vector3(0, 1, 0),
    new Vector3(0, 0, 1),
  ].map((v) => v.applyQuaternion(inv));
  const project = (v: Vector3) => [50 + v.x * 25, 50 - v.y * 25];
  const faces = (Object.keys(views) as View[])
    .slice(1)
    .map((name) => {
      const n = new Vector3(...views[name]);
      const up = Math.abs(n.z) ? new Vector3(0, n.z, 0) : new Vector3(0, 0, 1);
      const right = up.clone().cross(n);
      [up, right, n].forEach((v) => v.applyQuaternion(inv));
      const corners = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]
        .map(([a, b]) =>
          project(
            n.clone().addScaledVector(right, a).addScaledVector(up, b),
          ).join(),
        )
        .join(" ");
      const [x, y] = project(n);
      return { name, n, corners, x, y, right, up };
    })
    .filter((f) => f.n.z > 0.01);
  return (
    <>
      <svg className="cube" viewBox="0 0 100 100">
        {faces.map(({ name, corners, x, y, n, right, up }) => (
          <g key={name} onClick={() => view(name)}>
            <title>{name} view</title>
            <polygon
              points={corners}
              fill={
                name === "Top"
                  ? "#d5e0ef"
                  : name === "Right"
                    ? "#8494ad"
                    : "#acbbd0"
              }
              stroke="#435168"
              strokeWidth="1.3"
              strokeLinejoin="round"
            />
            {n.z > 0.18 && (
              <text
                textAnchor="middle"
                dominantBaseline="central"
                transform={
                  "matrix(" +
                  [right.x, -right.y, -up.x, up.y, x, y].join(" ") +
                  ")"
                }
              >
                {name.toUpperCase()}
              </text>
            )}
          </g>
        ))}
      </svg>
      <svg className="triad" viewBox="0 0 100 100">
        {axes.map((v, i) => (
          <g key={i} stroke={["#f8797e", "#59d591", "#619dff"][i]}>
            <path d={"M50 50 L" + project(v).join(" ")} strokeWidth="2.3" />
            <circle cx={project(v)[0]} cy={project(v)[1]} r="2" />
            <text
              x={project(v.clone().multiplyScalar(1.5))[0]}
              y={project(v.clone().multiplyScalar(1.5))[1] + 4}
              fill={["#f8797e", "#59d591", "#619dff"][i]}
              stroke="none"
              textAnchor="middle"
            >
              {"XYZ"[i]}
            </text>
          </g>
        ))}
        <circle cx="50" cy="50" r="3.5" fill="#c6d4e3" />
      </svg>
    </>
  );
}
