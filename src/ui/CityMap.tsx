/**
 * The city by ear. Quiet neighbourhoods are just pencilled names; a neighbourhood with two or more
 * people on air gets a dot and sound rings, more rings the busier it is. Counts only, never people.
 */
import React from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { areaById } from '@/data/areas';
import { MAPS, TORONTO_ON_AROUND, type MapName } from '@/data/mapLayout';
import type { MapArea } from '@/data';
import { colors } from '@/theme';
import { Txt } from './print';

const rings = (onAir: number) => (onAir >= 6 ? 4 : onAir >= 4 ? 3 : onAir >= 2 ? 2 : 0);

export function CityMap({
  name,
  data,
  width,
  selected,
  onPick,
  onToronto,
  compact,
}: {
  name: MapName;
  data: MapArea[];
  width: number;
  selected?: string | null;
  onPick?: (areaId: string) => void;
  /** On the Around Toronto map, tapping "toronto" goes back to the city. */
  onToronto?: () => void;
  /** The little version on the City tab: shoreline and dots only. */
  compact?: boolean;
}) {
  const { spots, rivers } = MAPS[name];
  const s = width / 330; // everything was sized for a 330-wide map
  const height = Math.round(width * 1.05);
  const shore = height * 0.88;
  const at = (x: number, y: number) => ({ x: 14 * s + x * (width - 28 * s), y: 16 * s + y * (shore - 44 * s) });
  const byId = new Map(data.map((a) => [a.areaId, a]));
  const busiest = [...data].filter((a) => a.top && spots.some(([id]) => id === a.areaId)).sort((a, b) => b.onAir - a.onAir)[0];
  const labelW = 104 * s;
  const left = (x: number) => Math.min(Math.max(x - labelW / 2, 2), width - labelW - 2);

  return (
    <View style={{ width, height, backgroundColor: colors.paper }}>
      <Svg width={width} height={height} style={{ position: 'absolute' }}>
        {rivers ? (
          <>
            <Path d={`M${width * 0.03} 0 C${width * 0.06} ${shore * 0.4} ${width * 0.01} ${shore * 0.7} ${width * 0.04} ${shore}`} stroke={colors.inkFaint} strokeWidth={1.2} strokeDasharray="3 4" fill="none" />
            <Path d={`M${width * 0.7} 0 C${width * 0.66} ${shore * 0.35} ${width * 0.73} ${shore * 0.7} ${width * 0.68} ${shore}`} stroke={colors.inkFaint} strokeWidth={1.2} strokeDasharray="3 4" fill="none" />
          </>
        ) : null}
        <Path
          d={`M0 ${shore} C${width * 0.15} ${shore - 12 * s} ${width * 0.3} ${shore + 8 * s} ${width * 0.45} ${shore - 4 * s} C${width * 0.6} ${shore - 14 * s} ${width * 0.75} ${shore + 8 * s} ${width} ${shore - 6 * s} L${width} ${height} L0 ${height} Z`}
          fill="#C9D8E6"
          stroke={colors.ink}
          strokeWidth={1.5}
        />
        {spots.map(([id, , x, y]) => {
          const n = rings(byId.get(id)?.onAir ?? 0);
          if (!n) return null;
          const p = at(x, y);
          const r0 = (6 + n) * s;
          return (
            <React.Fragment key={id}>
              {Array.from({ length: n }, (_, i) => n - i).map((i) => (
                <Circle key={i} cx={p.x} cy={p.y} r={r0 + i * 9 * s} stroke={colors.tomato} strokeWidth={Math.max(0.6, 1.6 - i * 0.25)} opacity={1.1 - i * 0.22} fill="none" />
              ))}
              <Circle cx={p.x} cy={p.y} r={r0} fill={colors.tomato} stroke={colors.ink} strokeWidth={1.5} />
            </React.Fragment>
          );
        })}
      </Svg>

      {compact ? null : (
        <Txt variant="meta" center style={{ position: 'absolute', left: 0, right: 0, bottom: 8 * s }}>
          lake ontario
        </Txt>
      )}

      {name === 'around' && !compact ? (
        <Pressable
          onPress={onToronto}
          disabled={!onToronto}
          accessibilityRole="button"
          accessibilityLabel="Toronto: open the Toronto map"
          style={{ position: 'absolute', left: left(at(TORONTO_ON_AROUND.x, 0).x), top: at(0, TORONTO_ON_AROUND.y).y - 14, width: labelW, height: 28, justifyContent: 'center' }}
        >
          <Txt variant="hand" center color={colors.inkSoft} style={{ fontSize: 22, lineHeight: 24 }}>
            toronto →
          </Txt>
        </Pressable>
      ) : null}

      {compact
        ? null
        : spots.map(([id, label, x, y]) => {
            const onAir = byId.get(id)?.onAir ?? 0;
            const busy = rings(onAir) > 0;
            const p = at(x, y);
            const sel = selected === id;
            return (
              <Pressable
                key={id}
                onPress={onPick ? () => onPick(id) : undefined}
                disabled={!onPick}
                accessibilityRole={onPick ? 'button' : undefined}
                accessibilityLabel={`${areaById(id).name}: ${busy ? `${onAir} on air` : 'quiet'}`}
                accessibilityState={{ selected: sel }}
                hitSlop={6}
                style={{ position: 'absolute', left: left(p.x), top: busy ? p.y + (8 + rings(onAir)) * s : p.y - 9, width: labelW, alignItems: 'center' }}
              >
                <Txt
                  variant={busy ? 'small' : 'meta'}
                  numberOfLines={1}
                  color={busy ? colors.ink : colors.inkFaint}
                  style={{ fontSize: busy ? 13 : 11, lineHeight: busy ? 15 : 13, backgroundColor: sel ? colors.highlighter : 'transparent', paddingHorizontal: sel ? 3 : 0 }}
                >
                  {busy ? label : label.toLowerCase()}
                </Txt>
                {busy ? (
                  <Txt variant="meta" color={colors.inkSoft} style={{ fontSize: 10, lineHeight: 12 }}>
                    {`${onAir} on air`}
                  </Txt>
                ) : null}
              </Pressable>
            );
          })}

      {busiest?.top && !compact
        ? (() => {
            const spot = spots.find(([id]) => id === busiest.areaId)!;
            const p = at(spot[2], spot[3]);
            const tagW = 120 * s;
            return (
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: Math.min(p.x + 18 * s, width - tagW - 4),
                  top: p.y - 30 * s,
                  maxWidth: tagW,
                  backgroundColor: colors.highlighter,
                  borderWidth: 1.5,
                  borderColor: colors.ink,
                  paddingHorizontal: 5,
                  paddingVertical: 1,
                  transform: [{ rotate: '-4deg' }],
                }}
              >
                <Txt variant="meta" numberOfLines={1} style={{ fontSize: 11 }}>
                  {`${busiest.top.track.title} · ${busiest.top.people}`}
                </Txt>
              </View>
            );
          })()
        : null}
    </View>
  );
}

/** The key under the map: what the rings mean. */
export function MapKey() {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 10, alignItems: 'center' }}>
      <Txt variant="meta" color={colors.inkFaint}>
        pencil = quiet
      </Txt>
      {[2, 4, 6].map((n) => (
        <View key={n} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <Svg width={22} height={22}>
            {Array.from({ length: rings(n) }, (_, i) => i + 1).map((i) => (
              <Circle key={i} cx={11} cy={11} r={3 + i * 2.2} stroke={colors.tomato} strokeWidth={0.9} fill="none" />
            ))}
            <Circle cx={11} cy={11} r={3} fill={colors.tomato} />
          </Svg>
          <Txt variant="meta">{n === 2 ? '2–3' : n === 4 ? '4–5' : '6+'}</Txt>
        </View>
      ))}
    </View>
  );
}
