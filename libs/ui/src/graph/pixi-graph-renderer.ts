import {
  autoDetectRenderer,
  Container,
  Graphics,
  Particle,
  ParticleContainer,
  Text,
  Texture,
  type Renderer,
} from 'pixi.js';
import type { GraphData } from '@mycel/core/graph';
import type { GraphRenderer } from './graph-renderer';
import {
  FADED_ALPHA,
  particleColor,
  labelAlpha,
  labelledNodes,
  neighboursOf,
  nodeColor,
  nodeRadius,
  type GraphFrame,
  type SceneColor,
} from './graph-scene';

/** Radius der Kreis-Textur in Pixeln; gezeichnet wird skaliert. */
const CIRCLE_RADIUS = 64;
/** Länge der Pfeil-Textur in Pixeln. */
const ARROW_LENGTH = 32;
/** Höchstzahl gleichzeitig sichtbarer Beschriftungen; jede ist eine eigene Textur. */
const LABEL_LIMIT = 200;
const LABEL_FONT_SIZE = 12;
/** Weiß als Grundfarbe der Texturen; eingefärbt wird je Knoten über `tint`. */
const TEXTURE_FILL = 0xffffff;

function particleContainer(): ParticleContainer {
  return new ParticleContainer({
    dynamicProperties: { position: true, vertex: true, rotation: true, color: true, uvs: false },
  });
}

/**
 * Zeichnet den Graph mit PixiJS (Bauplan 8: Graph mit PixiJS). Knoten, Linien und Pfeile sind
 * Partikel mit je einer gemeinsamen Textur, damit auch 10.000 Knoten in wenigen Draw-Calls
 * landen; Beschriftungen sind Texte in Bildschirmgröße, nur für die wichtigsten sichtbaren
 * Knoten. Farben kommen fertig aus dem Bild (`GraphFrame.palette`), also aus den Rollen.
 */
class PixiGraphRenderer implements GraphRenderer {
  private readonly stage = new Container();
  private readonly world = new Container();
  private readonly lines = particleContainer();
  private readonly arrows = particleContainer();
  private readonly nodes = particleContainer();
  private readonly labels = new Container();
  private readonly labelTexts = new Map<number, Text>();
  private data: GraphData | null = null;
  private neighbours: readonly number[][] = [];
  private labelStyle = '';
  private width = 0;
  private height = 0;

  constructor(
    private readonly renderer: Renderer,
    private readonly circle: Texture,
    private readonly arrow: Texture,
  ) {
    this.world.addChild(this.lines, this.arrows, this.nodes);
    this.stage.addChild(this.world, this.labels);
  }

  render(frame: GraphFrame): void {
    const { viewport, camera } = frame;
    if (viewport.width !== this.width || viewport.height !== this.height) {
      this.width = viewport.width;
      this.height = viewport.height;
      this.renderer.resize(viewport.width, viewport.height);
    }
    if (frame.data !== this.data) this.rebuild(frame.data);

    this.world.scale.set(camera.scale);
    this.world.position.set(
      viewport.width / 2 - camera.x * camera.scale,
      viewport.height / 2 - camera.y * camera.scale,
    );

    const highlighted = new Set<number>();
    if (frame.hovered >= 0) {
      highlighted.add(frame.hovered);
      for (const neighbour of this.neighbours[frame.hovered] ?? []) highlighted.add(neighbour);
    }
    this.drawNodes(frame, highlighted);
    this.drawLinks(frame);
    this.drawLabels(frame, highlighted);
    this.renderer.render(this.stage);
  }

  destroy(): void {
    for (const text of this.labelTexts.values()) text.destroy(true);
    this.labelTexts.clear();
    this.stage.destroy({ children: true });
    this.circle.destroy(true);
    this.arrow.destroy(true);
    this.renderer.destroy({ removeView: false });
  }

  /** Neue Knotenliste: Partikel neu anlegen, Beschriftungen verwerfen (Indizes ändern sich). */
  private rebuild(data: GraphData): void {
    this.data = data;
    this.neighbours = neighboursOf(data);
    this.nodes.particleChildren = data.nodes.map(
      () => new Particle({ texture: this.circle, anchorX: 0.5, anchorY: 0.5 }),
    );
    this.lines.particleChildren = data.links.map(
      () => new Particle({ texture: Texture.WHITE, anchorX: 0, anchorY: 0.5 }),
    );
    this.arrows.particleChildren = data.links.map(
      () => new Particle({ texture: this.arrow, anchorX: 1, anchorY: 0.5 }),
    );
    this.nodes.update();
    this.lines.update();
    this.arrows.update();
    for (const text of this.labelTexts.values()) text.destroy(true);
    this.labelTexts.clear();
  }

  private drawNodes(frame: GraphFrame, highlighted: ReadonlySet<number>): void {
    const { data, positions, camera, display, palette } = frame;
    const minimum = 1.5 / camera.scale;
    const particles = this.nodes.particleChildren;
    data.nodes.forEach((node, i) => {
      const particle = particles[i];
      if (!particle) return;
      particle.x = positions[i * 2] ?? 0;
      particle.y = positions[i * 2 + 1] ?? 0;
      const radius = Math.max(minimum, nodeRadius(node.degree, display.nodeSizeMultiplier));
      particle.scaleX = particle.scaleY = radius / CIRCLE_RADIUS;
      let color: SceneColor =
        i === frame.hovered
          ? palette.highlightFill
          : nodeColor(
              node.kind,
              frame.groups[i] ?? -1,
              i === frame.focused,
              palette,
              frame.groupColors,
            );
      if (frame.hovered >= 0 && !highlighted.has(i)) {
        color = { rgb: color.rgb, alpha: color.alpha * FADED_ALPHA };
      }
      particle.color = particleColor(color);
    });
  }

  private drawLinks(frame: GraphFrame): void {
    const { data, positions, camera, display, palette } = frame;
    // Linien bleiben auf dem Bildschirm etwa gleich dick; beim Hineinzoomen etwas kräftiger.
    const thickness =
      (display.lineSizeMultiplier * Math.min(2, Math.max(0.6, camera.scale))) / camera.scale;
    const arrowLength = (6 * Math.max(1, display.lineSizeMultiplier)) / camera.scale;
    const lineTexture = Texture.WHITE;
    const lines = this.lines.particleChildren;
    const arrows = this.arrows.particleChildren;
    data.links.forEach((link, i) => {
      const line = lines[i];
      const arrow = arrows[i];
      if (!line || !arrow) return;
      const sx = positions[link.source * 2] ?? 0;
      const sy = positions[link.source * 2 + 1] ?? 0;
      const tx = positions[link.target * 2] ?? 0;
      const ty = positions[link.target * 2 + 1] ?? 0;
      const length = Math.hypot(tx - sx, ty - sy);
      const angle = Math.atan2(ty - sy, tx - sx);
      const touching =
        frame.hovered >= 0 && (link.source === frame.hovered || link.target === frame.hovered);
      const faded = frame.hovered >= 0 && !touching;

      const lineColor = touching ? palette.highlightLine : palette.line;
      line.x = sx;
      line.y = sy;
      line.rotation = angle;
      line.scaleX = length / lineTexture.width;
      line.scaleY = thickness / lineTexture.height;
      line.color = particleColor(lineColor, faded ? FADED_ALPHA : 1);

      const target = data.nodes[link.target];
      const radius = target ? nodeRadius(target.degree, display.nodeSizeMultiplier) : 0;
      const tip = Math.max(0, length - radius);
      arrow.x = sx + Math.cos(angle) * tip;
      arrow.y = sy + Math.sin(angle) * tip;
      arrow.rotation = angle;
      arrow.scaleX = arrow.scaleY = display.showArrow ? arrowLength / ARROW_LENGTH : 0;
      arrow.color = particleColor(
        touching ? palette.highlightLine : palette.arrow,
        faded ? FADED_ALPHA : 1,
      );
    });
  }

  private drawLabels(frame: GraphFrame, highlighted: ReadonlySet<number>): void {
    const { data, positions, camera, viewport, display, palette } = frame;
    const style = `${frame.fontFamily}|${palette.text.rgb}`;
    if (style !== this.labelStyle) {
      this.labelStyle = style;
      for (const text of this.labelTexts.values()) text.destroy(true);
      this.labelTexts.clear();
    }

    const wanted = labelledNodes(frame, this.neighbours, LABEL_LIMIT);
    const keep = new Set(wanted);
    for (const [index, text] of this.labelTexts) {
      if (keep.has(index)) continue;
      text.destroy(true);
      this.labelTexts.delete(index);
    }

    const fade = labelAlpha(camera.scale, display.textFadeMultiplier);
    for (const index of wanted) {
      const node = data.nodes[index];
      if (!node) continue;
      let text = this.labelTexts.get(index);
      if (!text) {
        text = new Text({
          text: node.label,
          resolution: this.renderer.resolution,
          style: {
            fontFamily: frame.fontFamily,
            fontSize: LABEL_FONT_SIZE,
            fill: palette.text.rgb,
          },
        });
        text.anchor.set(0.5, 0);
        this.labels.addChild(text);
        this.labelTexts.set(index, text);
      }
      const radius = Math.max(
        1.5,
        nodeRadius(node.degree, display.nodeSizeMultiplier) * camera.scale,
      );
      text.x = Math.round(
        ((positions[index * 2] ?? 0) - camera.x) * camera.scale + viewport.width / 2,
      );
      text.y = Math.round(
        ((positions[index * 2 + 1] ?? 0) - camera.y) * camera.scale +
          viewport.height / 2 +
          radius +
          3,
      );
      const important =
        index === frame.hovered || index === frame.focused || highlighted.has(index);
      const alpha = important ? 1 : frame.hovered >= 0 ? fade * FADED_ALPHA : fade;
      text.alpha = alpha * palette.text.alpha;
      text.visible = alpha > 0.01;
    }
  }
}

/** Baut den Renderer für ein Canvas; WebGL, weil WebGPU in Electron noch nicht überall läuft. */
export async function createPixiGraphRenderer(canvas: HTMLCanvasElement): Promise<GraphRenderer> {
  const view = canvas.ownerDocument.defaultView;
  const renderer = await autoDetectRenderer({
    canvas,
    width: Math.max(1, canvas.clientWidth),
    height: Math.max(1, canvas.clientHeight),
    backgroundAlpha: 0,
    antialias: true,
    autoDensity: true,
    resolution: view?.devicePixelRatio ?? 1,
    preference: 'webgl',
  });

  const circleShape = new Graphics().circle(0, 0, CIRCLE_RADIUS).fill({ color: TEXTURE_FILL });
  const circle = renderer.generateTexture({ target: circleShape, antialias: true, resolution: 1 });
  circleShape.destroy();
  const arrowShape = new Graphics()
    .poly([0, 0, ARROW_LENGTH, ARROW_LENGTH / 2, 0, ARROW_LENGTH])
    .fill({ color: TEXTURE_FILL });
  const arrow = renderer.generateTexture({ target: arrowShape, antialias: true, resolution: 1 });
  arrowShape.destroy();
  return new PixiGraphRenderer(renderer, circle, arrow);
}
