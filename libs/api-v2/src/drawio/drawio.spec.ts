// @vitest-environment jsdom
import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { parseStyle, readCells, readDrawio, type DrawioCell } from './drawio-file';
import { mapStyle } from './drawio-style';

const MODEL =
  '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>' +
  '<object id="2" label="Größe"><mxCell style="ellipse;html=1" vertex="1" parent="1">' +
  '<mxGeometry x="10" y="20" width="30" height="40" as="geometry"/></mxCell></object>' +
  '<mxCell id="3" edge="1" source="2" parent="1"><mxGeometry relative="1" as="geometry">' +
  '<mxPoint x="5" y="6" as="targetPoint"/><Array as="points"><mxPoint x="1" y="2"/></Array>' +
  '</mxGeometry></mxCell></root></mxGraphModel>';

function cell(style: string, kind: DrawioCell['kind'] = 'vertex'): DrawioCell {
  return {
    id: 'a',
    parent: '1',
    kind,
    label: '',
    ...parseStyle(style),
    source: null,
    target: null,
    isVisible: true,
    isCollapsed: false,
    geometry: null,
  };
}

const known = (name: string) => ['ellipse', 'rectangle', 'arrowConnector'].includes(name);

describe('readDrawio', () => {
  it('liest lesbare und gepackte Seiten gleich', async () => {
    const packed = deflateRawSync(Buffer.from(encodeURIComponent(MODEL))).toString('base64');
    const file = `<mxfile><diagram name="Offen">${MODEL}</diagram><diagram>${packed}</diagram></mxfile>`;
    const pages = await readDrawio(file, document);
    expect(pages.map(({ name }) => name)).toEqual(['Offen', 'Seite 2']);
    for (const { model } of pages) {
      const cells = readCells(model);
      expect(cells.map(({ kind }) => kind)).toEqual(['layer', 'layer', 'vertex', 'edge']);
      expect(cells[2]).toMatchObject({
        id: '2',
        label: 'Größe',
        styleNames: ['ellipse'],
        geometry: { x: 10, y: 20, width: 30, height: 40 },
      });
      expect(cells[3]).toMatchObject({
        source: '2',
        geometry: { isRelative: true, targetPoint: { x: 5, y: 6 }, points: [{ x: 1, y: 2 }] },
      });
    }
  });

  it('meldet Dateien ohne Diagramm', async () => {
    await expect(readDrawio('kein XML', document)).rejects.toThrow('kein gültiges Diagramm');
    await expect(readDrawio('<mxfile/>', document)).rejects.toThrow('kein Diagramm');
  });
});

describe('mapStyle', () => {
  it('übersetzt Namen, Schalter, Zahlen und Farben', () => {
    const { style } = mapStyle(
      cell(
        'ellipse;dashed=1;strokeWidth=2;fillColor=light-dark(rgb(1, 2, 3),#000);fontColor=default',
      ),
      known,
    );
    expect(style).toEqual({
      shape: 'ellipse',
      perimeter: 'ellipsePerimeter',
      dashed: true,
      strokeWidth: 2,
      fillColor: 'rgb(1, 2, 3)',
      fontColor: '#000000',
    });
  });

  it('nennt unbekannte Formen und zeichnet sie als Rechteck', () => {
    const { style, unknownShape } = mapStyle(cell('shape=mxgraph.aws4.lambda'), known);
    expect(unknownShape).toBe('mxgraph.aws4.lambda');
    expect(style).not.toHaveProperty('shape');
  });

  it('behält nur Bilder aus der Datei und keine Adressen', () => {
    const { style } = mapStyle(
      cell('image=https://example.com/a.png;fillColor=url(https://x);strokeColor="><script>'),
      known,
    );
    expect(style).toEqual({});
    expect(mapStyle(cell('image=data:image/png,AAAA'), known).style).toEqual({
      image: 'data:image/png;base64,AAAA',
    });
  });

  it('verbindet gerade, wenn der Weg der Linie unbekannt ist', () => {
    expect(mapStyle(cell('edgeStyle=none', 'edge'), known).style).toEqual({
      endArrow: 'classic',
      noEdgeStyle: true,
    });
    expect(mapStyle(cell('shape=flexArrow', 'edge'), known).style['shape']).toBe('arrowConnector');
  });
});
