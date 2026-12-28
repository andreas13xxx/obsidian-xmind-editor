import type { Theme } from '../model/index';
import { XMIND_COLOR_THEMES } from './xmind-color-themes';

/** Built-in themes of the picker. Every theme is a plain XMind theme: colours of the branches, background and one style per role. */
export interface ThemePreset {
  id: string;
  label: string;
  /** German name, when it differs (XMind's own colour themes). */
  labelDe?: string;
  theme: Theme;
}

interface Spec {
  id: string;
  label: string;
  bg: string;
  branches: string;
  ink: string;
  central: { fill: string; text: string; shape: string };
  main: { text: string; shape: string };
  sub: { text: string };
  font: string;
}

function build(s: Spec): ThemePreset {
  const role = (properties: Record<string, string>): { properties: Record<string, string>; extra: Record<string, unknown> } => ({ properties, extra: {} });
  return {
    id: s.id,
    label: s.label,
    theme: {
      id: `map-weaver.${s.id}`,
      title: s.label,
      roles: {
        map: role({ 'svg:fill': s.bg, 'multi-line-colors': s.branches, 'color-list': s.branches, 'line-tapered': 'none' }),
        centralTopic: role({ 'fo:font-family': s.font, 'fo:font-size': '28pt', 'fo:font-weight': '600', 'fo:color': s.central.text, 'svg:fill': s.central.fill, 'fill-pattern': 'solid', 'shape-class': `org.xmind.topicShape.${s.central.shape}`, 'line-width': '3pt', 'line-class': 'org.xmind.branchConnection.curve', 'border-line-width': '0' }),
        mainTopic: role({ 'fo:font-family': s.font, 'fo:font-size': '18pt', 'fo:font-weight': '500', 'fo:color': s.main.text, 'svg:fill': 'inherited', 'fill-pattern': 'solid', 'shape-class': `org.xmind.topicShape.${s.main.shape}`, 'line-width': 'inherited', 'line-color': 'inherited', 'border-line-width': '0' }),
        subTopic: role({ 'fo:font-family': s.font, 'fo:font-size': '14pt', 'fo:font-weight': '400', 'fo:color': s.sub.text, 'fill-pattern': 'none', 'shape-class': 'org.xmind.topicShape.underline', 'line-width': 'inherited', 'line-color': 'inherited', 'border-line-width': '0' }),
        boundary: role({ 'line-color': s.ink, 'svg:fill': s.ink, 'line-width': '2pt', 'line-pattern': 'dash', 'shape-class': 'org.xmind.boundaryShape.roundedRect' }),
        summary: role({ 'line-color': s.ink, 'line-width': '2pt', 'shape-class': 'org.xmind.summaryShape.round' }),
        relationship: role({ 'line-color': s.ink, 'line-width': '2pt', 'line-pattern': 'dash', 'shape-class': 'org.xmind.relationshipShape.curved' }),
      },
      extra: {},
    },
  };
}

export const THEME_PRESETS: readonly ThemePreset[] = [
  build({ id: 'business', label: 'Business', bg: '#ffffff', branches: '#1F2766 #4D86DB #52CC83 #F6A04D #99142F #245570', ink: '#1F2766', central: { fill: '#1F2766', text: '#ffffff', shape: 'roundedRect' }, main: { text: '#ffffff', shape: 'roundedRect' }, sub: { text: '#1F2766' }, font: 'Helvetica Neue' }),
  build({ id: 'fresh', label: 'Fresh', bg: '#ffffff', branches: '#00BC7B #486AFF #F3D321 #F6A04D #F9423A #4D49BE', ink: '#00BC7B', central: { fill: '#00BC7B', text: '#ffffff', shape: 'ellipse' }, main: { text: '#ffffff', shape: 'roundedRect' }, sub: { text: '#222222' }, font: 'Helvetica Neue' }),
  build({ id: 'pastel', label: 'Pastel', bg: '#fdf8f0', branches: '#E6A5A5 #A5C8E6 #B5E6A5 #E6D6A5 #C9A5E6 #A5E6D9', ink: '#9a7b7b', central: { fill: '#7a6f9b', text: '#ffffff', shape: 'roundedRect' }, main: { text: '#3a3a3a', shape: 'roundedRect' }, sub: { text: '#3a3a3a' }, font: 'Georgia' }),
  build({ id: 'dark', label: 'Dark', bg: '#1f2933', branches: '#F9A826 #52CC83 #4D86DB #E4572E #C77DFF #2EC4B6', ink: '#cbd2d9', central: { fill: '#F9A826', text: '#1f2933', shape: 'roundedRect' }, main: { text: '#1f2933', shape: 'roundedRect' }, sub: { text: '#f5f7fa' }, font: 'Helvetica Neue' }),
  build({ id: 'mono', label: 'Mono', bg: '#ffffff', branches: '#222222 #555555 #888888 #333333 #666666 #999999', ink: '#222222', central: { fill: '#222222', text: '#ffffff', shape: 'rect' }, main: { text: '#ffffff', shape: 'rect' }, sub: { text: '#222222' }, font: 'Arial' }),
  // XMind 27's own colour themes, colourful tab first, then the classic tab
  ...XMIND_COLOR_THEMES.map((x) => ({
    id: x.id,
    label: `${x.label} (XMind${x.classic ? ', classic' : ''})`,
    labelDe: `${x.labelDe} (XMind${x.classic ? ', klassisch' : ''})`,
    theme: x.theme,
  })),
];
