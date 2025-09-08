import { useEffect, useMemo, useRef, useState } from "react";
import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  drag,
  select,
  SimulationNodeDatum,
  SimulationLinkDatum,
} from "d3";

// ---------- Config ----------
const WIDTH = 600;
const HEIGHT = 480;

const FONT_FAMILY =
  "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
const FONT_SIZE = 12; // px
const LINE_HEIGHT = 16; // px
const PAD_X = 10; // horizontal padding inside rect
const PAD_Y = 8; // vertical padding inside rect
const MAX_LINE_WIDTH = 160; // wrap width in px (tweak as you like)

// ---------- Types ----------
interface GraphNode extends SimulationNodeDatum {
  id: string;
  label: string;
  lines: string[]; // wrapped label lines
  w: number; // text width (longest line)
  h: number; // text height (lines * LINE_HEIGHT)
}
interface GraphLink extends SimulationLinkDatum<GraphNode> {
  source: string | GraphNode;
  target: string | GraphNode;
  label?: string;
}

// ---------- Data ----------
const rawNodes = [
  { id: "A", label: "Wework frontend" },
  { id: "B", label: "UMS" },
  { id: "C", label: "Checkout" },
  { id: "D", label: "Global" },
];
const rawLinks: GraphLink[] = [
  { source: "A", target: "B", label: "connecton" },
  { source: "A", target: "C", label: "connection C" },
  { source: "B", target: "D", label: "connection D" },
  { source: "C", target: "D", label: "connection D" },
];

// ---------- Helpers ----------
function makeMeasurer(fontSize = FONT_SIZE, fontFamily = FONT_FAMILY) {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  ctx.font = `${fontSize}px ${fontFamily}`;
  return (text: string) => ctx.measureText(text).width;
}

function wrapText(
  text: string,
  measure: (s: string) => number,
  maxWidth = MAX_LINE_WIDTH
): { lines: string[]; width: number; height: number } {
  // Simple greedy wrap
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";

  for (const word of words) {
    const tentative = line ? `${line} ${word}` : word;
    if (measure(tentative) <= maxWidth) {
      line = tentative;
    } else {
      if (line) lines.push(line);
      // If a single word is longer than max, hard-split it
      if (measure(word) > maxWidth) {
        let chunk = "";
        for (const ch of word) {
          const t2 = chunk + ch;
          if (measure(t2) > maxWidth && chunk) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk = t2;
          }
        }
        if (chunk) {
          line = chunk;
        } else {
          line = "";
        }
      } else {
        line = word;
      }
    }
  }
  if (line) lines.push(line);

  const width = Math.max(...lines.map(measure), 1);
  const height = lines.length * LINE_HEIGHT;
  return { lines, width, height };
}

function boxRadius(node: GraphNode) {
  // Use half-diagonal of the outer rect for collision
  const w = node.w + 2 * PAD_X;
  const h = node.h + 2 * PAD_Y;
  return Math.hypot(w, h) / 2;
}

// ---------- App ----------
export default function App() {
  const svgRef = useRef<SVGSVGElement>(null);
  const simRef = useRef<d3.Simulation<GraphNode, GraphLink> | null>(null);

  // Measure and prepare nodes once
  const prepared = useMemo<{
    nodes: GraphNode[];
    links: GraphLink[];
  }>(() => {
    const measure = makeMeasurer();
    const nodes: GraphNode[] = rawNodes.map((n) => {
      const { lines, width, height } = wrapText(
        n.label,
        measure,
        MAX_LINE_WIDTH
      );
      return {
        id: n.id,
        label: n.label,
        lines,
        w: width,
        h: height,
        x: undefined,
        y: undefined,
      };
    });
    // clone links so d3 can mutate source/target
    const links = rawLinks.map((l) => ({ ...l }));
    return { nodes, links };
  }, []);

  // Keep nodes array stable; re-render via a tick counter
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const simulation = forceSimulation<GraphNode>(prepared.nodes)
      .force(
        "link",
        forceLink<GraphNode, GraphLink>(prepared.links)
          .id((d) => d.id)
          .distance(110)
      )
      .force("charge", forceManyBody().strength(-2000))
      .force("center", forceCenter(WIDTH / 2, HEIGHT / 2))
      .force(
        "collision",
        forceCollide<GraphNode>().radius((d) => boxRadius(d) + 6)
      );

    simRef.current = simulation;
    const onTick = () => setTick((t) => t + 1);
    simulation.on("tick", onTick);

    return () => {
      simulation.on("tick", null);
      simulation.stop();
      simRef.current = null;
    };
  }, [prepared.nodes, prepared.links]);

  // Attach drag to each <g.node> with proper data binding
  useEffect(() => {
    if (!svgRef.current || !simRef.current) return;

    const nodeById = new Map(prepared.nodes.map((n) => [n.id, n]));

    const dragBehavior = drag<SVGGElement, GraphNode>()
      .on("start", (event, d) => {
        if (!event.active) simRef.current!.alphaTarget(0.3).restart();
        d.fx = d.x;
        d.fy = d.y;
      })
      .on("drag", (event, d) => {
        d.fx = event.x;
        d.fy = event.y;
      })
      .on("end", (event, d) => {
        if (!event.active) simRef.current!.alphaTarget(0);
        d.fx = null;
        d.fy = null;
      });

    const svg = select(svgRef.current);
    const sel = svg
      .selectAll<SVGGElement, GraphNode>("g.node")
      .each(function () {
        const id = (this as SVGGElement).dataset.id!;
        const datum = nodeById.get(id);
        if (datum) select(this).datum(datum);
      })
      .call(dragBehavior as any);

    return () => {
      sel.on(".drag", null);
    };
  }, [prepared.nodes]);

  // convenience to read positions safely
  const x = (n: GraphNode) => n.x ?? 0;
  const y = (n: GraphNode) => n.y ?? 0;

  return (
    <div className="App" style={{ fontFamily: FONT_FAMILY }}>
      <h1 style={{ margin: "12px 0" }}>D3 Force Simulation</h1>

      <svg
        ref={svgRef}
        width={WIDTH}
        height={HEIGHT}
        style={{
          border: "1px solid #ccc",
          borderRadius: 8,
          background: "#fafafa",
        }}
      >
        {/* Links (use mutated source/target from d3) */}
        {(
          prepared.links as any as {
            source: GraphNode;
            target: GraphNode;
            label: string;
          }[]
        ).map((l, i) => {
          return (
            <>
              <line
                key={i}
                x1={x(l.source)}
                y1={y(l.source)}
                x2={x(l.target)}
                y2={y(l.target)}
                stroke="#9aa3a8"
                strokeWidth={2}
              />
              <text
                key={i}
                x={x(l.source) + (x(l.target) - x(l.source)) / 2}
                y={y(l.source) + (y(l.target) - y(l.source)) / 2}
                textAnchor="middle"
                fontFamily={FONT_FAMILY}
                fontSize={FONT_SIZE}
                color="black"
              >
                {l.label}
              </text>
            </>
          );
        })}

        {/* Nodes */}
        {prepared.nodes.map((n) => {
          const rectW = n.w + 2 * PAD_X;
          const rectH = n.h + 2 * PAD_Y;
          const startY = -((n.lines.length - 1) * LINE_HEIGHT) / 2; // center multi-line text

          return (
            <g
              key={n.id}
              className="node"
              data-id={n.id}
              transform={`translate(${x(n)}, ${y(n)})`}
              style={{ cursor: "grab" }}
            >
              <rect
                x={-rectW / 2}
                y={-rectH / 2}
                width={rectW}
                height={rectH}
                rx={8}
                fill="#69b3a2"
                stroke="#2c3e50"
                strokeWidth={2}
              />
              <text
                x={0}
                y={startY}
                textAnchor="middle"
                fontFamily={FONT_FAMILY}
                fontSize={FONT_SIZE}
                fill="black"
                style={{ pointerEvents: "none", userSelect: "none" }}
              >
                {n.lines.map((line, i) => (
                  <tspan key={i} x={0} dy={i === 0 ? 0 : LINE_HEIGHT}>
                    {line}
                  </tspan>
                ))}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
