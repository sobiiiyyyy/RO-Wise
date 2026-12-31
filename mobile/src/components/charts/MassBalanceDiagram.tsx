import { StyleSheet, View } from 'react-native';
import Svg, { Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { formatNumber } from '@/lib/format';
import { colors, fonts, streams } from '@/theme';

interface MassBalanceDiagramProps {
  feedFlowM3h: number;
  permeateFlowM3h: number;
  concentrateFlowM3h: number;
  feedTdsMgL: number | null;
  permeateTdsMgL: number | null;
  concentrateTdsMgL: number | null;
  recoveryPct: number;
}

const VIEW_W = 340;
const VIEW_H = 202;

function strokeFor(flow: number, maxFlow: number): number {
  if (!(maxFlow > 0) || !(flow > 0)) return 6;
  return Math.max(6, Math.min(20, 6 + 14 * (flow / maxFlow)));
}

function formatStream(flow: number, tds: number | null): string {
  const left = `${formatNumber(flow, flow % 1 === 0 ? 0 : 1)} m³/h`;
  return tds === null ? left : `${left} · ${formatNumber(tds, tds % 1 === 0 ? 0 : 1)} mg/L`;
}

/**
 * Stream-width mass balance: feed splits at the membranes into permeate and
 * concentrate. Stroke widths are proportional to flow and the colours match
 * every other stream drawing in RO-Wise.
 */
export function MassBalanceDiagram({
  feedFlowM3h,
  permeateFlowM3h,
  concentrateFlowM3h,
  feedTdsMgL,
  permeateTdsMgL,
  concentrateTdsMgL,
  recoveryPct,
}: MassBalanceDiagramProps) {
  const maxFlow = Math.max(feedFlowM3h, permeateFlowM3h, concentrateFlowM3h);
  const feedW = strokeFor(feedFlowM3h, maxFlow);
  const permW = strokeFor(permeateFlowM3h, maxFlow);
  const concW = strokeFor(concentrateFlowM3h, maxFlow);

  const feedPath = 'M 8 100 L 118 100';
  const permeatePath = 'M 224 90 C 254 90 258 54 328 54';
  const concentratePath = 'M 224 110 C 254 110 258 150 328 150';

  return (
    <View style={styles.wrap} accessibilityLabel="Mass balance diagram">
      <Svg width="100%" height={VIEW_H} viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}>
        <SvgText x={8} y={62} fill={streams.feed} fontFamily={fonts.bold} fontSize={10} letterSpacing={1}>
          FEED
        </SvgText>
        <SvgText x={8} y={79} fill={colors.ink[900]} fontFamily={fonts.bold} fontSize={11}>
          {formatStream(feedFlowM3h, feedTdsMgL)}
        </SvgText>

        <Path d={feedPath} stroke={streams.feed} strokeWidth={feedW} strokeLinecap="round" fill="none" />
        <Path
          d={feedPath}
          stroke={colors.white}
          strokeOpacity={0.55}
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeDasharray="0.1 12"
          fill="none"
        />

        <SvgText x={332} y={22} textAnchor="end" fill={streams.permeate} fontFamily={fonts.bold} fontSize={10} letterSpacing={1}>
          PERMEATE
        </SvgText>
        <SvgText x={332} y={39} textAnchor="end" fill={colors.ink[900]} fontFamily={fonts.bold} fontSize={11}>
          {formatStream(permeateFlowM3h, permeateTdsMgL)}
        </SvgText>
        <Path d={permeatePath} stroke={streams.permeate} strokeWidth={permW} strokeLinecap="round" fill="none" />
        <Path
          d={permeatePath}
          stroke={colors.white}
          strokeOpacity={0.55}
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeDasharray="0.1 12"
          fill="none"
        />

        <SvgText x={332} y={171} textAnchor="end" fill={streams.concentrate} fontFamily={fonts.bold} fontSize={10} letterSpacing={1}>
          CONCENTRATE
        </SvgText>
        <SvgText x={332} y={188} textAnchor="end" fill={colors.ink[900]} fontFamily={fonts.bold} fontSize={11}>
          {formatStream(concentrateFlowM3h, concentrateTdsMgL)}
        </SvgText>
        <Path d={concentratePath} stroke={streams.concentrate} strokeWidth={concW} strokeLinecap="round" fill="none" />
        <Path
          d={concentratePath}
          stroke={colors.white}
          strokeOpacity={0.55}
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeDasharray="0.1 12"
          fill="none"
        />

        <Rect x={112} y={76} width={112} height={48} rx={24} fill={colors.rail} />
        {Array.from({ length: 9 }).map((_, index) => {
          const x = 130 + index * 9.5;
          const half = index % 2 === 0 ? 12 : 8;
          return (
            <Line
              key={x}
              x1={x}
              x2={x}
              y1={100 - half}
              y2={100 + half}
              stroke={colors.brand[700]}
              strokeWidth={1.4}
              strokeLinecap="round"
            />
          );
        })}
        <Rect x={118} y={82} width={100} height={36} rx={18} fill={colors.rail} />
        <SvgText
          x={168}
          y={98}
          textAnchor="middle"
          fill={colors.white}
          fontFamily={fonts.bold}
          fontSize={8.5}
          letterSpacing={1}
        >
          RO MEMBRANES
        </SvgText>
        <SvgText
          x={168}
          y={111}
          textAnchor="middle"
          fill={colors.brand[300]}
          fontFamily={fonts.bold}
          fontSize={9}
        >
          {`${formatNumber(recoveryPct, 1)}% recovery`}
        </SvgText>
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%' },
});
