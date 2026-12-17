import Ionicons from '@expo/vector-icons/Ionicons';
import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { Children, Fragment, useId, type ComponentProps, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, RadialGradient, Rect, Stop, LinearGradient as SvgLinearGradient } from 'react-native-svg';
import { MARGE_ONGLETS, TAILLE_TACTILE, alpha, useTheme, type Theme, type Ton } from '../lib/theme';

/**
 * Design system of the app: OpenBTP's glass style (frosted panels on a soft
 * gradient page with blue halos), iOS-like typography and controls.
 * Chantier constraints stay first (SPEC §13): 56 px targets, strong contrast, icons.
 */

export type NomIcone = ComponentProps<typeof Ionicons>['name'];

/** CSS 140° (OpenBTP gradients) as expo-linear-gradient points. */
const DIAGONALE = { start: { x: 0.18, y: 0.12 }, end: { x: 0.82, y: 0.88 } };
const LIQUIDE = isLiquidGlassAvailable();

/** 'rgba(r,g,b,a)' → 'rgba(r,g,b,0)'. */
const sansAlpha = (rgba: string) => rgba.replace(/,\s*[\d.]+\)$/, ',0)');

export function couleurTon(t: Theme, ton: Ton) {
  return { ok: t.ok, attente: t.attente, probleme: t.probleme, accent: t.accent, neutre: t.neutre }[ton];
}

function degradeTon(t: Theme, ton: Ton): readonly [string, string] {
  if (ton === 'ok') return t.degradeOk;
  if (ton === 'probleme') return ['#e11d48', '#fb7185'];
  if (ton === 'attente') return ['#d97706', '#fbbf24'];
  if (ton === 'neutre') return [t.neutre, alpha(t.neutre, 0.7)];
  return t.degradeAccent;
}

export function Icone({ nom, taille = 22, couleur, style }: { nom: NomIcone; taille?: number; couleur?: string; style?: StyleProp<TextStyle> }) {
  const t = useTheme();
  return <Ionicons name={nom} size={taille} color={couleur ?? t.texte} style={style} />;
}

/** Page background: OpenBTP's --ob-page (linear gradient + three radial halos). */
export function Fond() {
  const t = useTheme();
  const id = useId().replace(/:/g, '');
  const v = t.verre;
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none" pointerEvents="none">
      <Defs>
        <SvgLinearGradient id={`${id}f`} x1="0.2" y1="0" x2="0.8" y2="1">
          <Stop offset="0" stopColor={v.fond[0]} />
          <Stop offset="1" stopColor={v.fond[1]} />
        </SvgLinearGradient>
        {v.halos.map((h, i) => (
          <RadialGradient key={i} id={`${id}h${i}`} cx={h.cx} cy={h.cy} rx={h.rx} ry={h.ry} fx={h.cx} fy={h.cy} gradientUnits="objectBoundingBox">
            <Stop offset="0" stopColor={h.couleur} stopOpacity={h.opacite} />
            <Stop offset="0.7" stopColor={h.couleur} stopOpacity={0} />
          </RadialGradient>
        ))}
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id}f)`} />
      {v.halos.map((_, i) => (
        <Rect key={i} width="100%" height="100%" fill={`url(#${id}h${i})`} />
      ))}
    </Svg>
  );
}

/**
 * Frosted glass surface. Controls (`liquide`) use the native Liquid Glass on
 * recent iOS; everywhere else: blur + translucent tint + thin border + top reflection.
 */
export function Verre({
  children,
  style,
  rayon = 22,
  teinte,
  liquide,
  ombre = true,
}: {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  rayon?: number;
  teinte?: string;
  liquide?: boolean;
  ombre?: boolean;
}) {
  const t = useTheme();
  if (liquide && LIQUIDE)
    return (
      <GlassView glassEffectStyle="regular" isInteractive tintColor={teinte} style={[{ borderRadius: rayon, overflow: 'hidden' }, style]}>
        {children}
      </GlassView>
    );
  return (
    <View style={[{ borderRadius: rayon }, ombre && { boxShadow: `0 12px 34px ${t.verre.ombre}` }, style]}>
      <View style={[StyleSheet.absoluteFill, styles.coque, { borderRadius: rayon, borderColor: t.verre.bord }]} pointerEvents="none">
        <BlurView intensity={40} tint={t.sombre ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: teinte ?? (liquide ? t.verre.surface : t.verre.carte) }]} />
        {/* Fade to the same colour at zero alpha: 'transparent' is black on iOS and greys the middle. */}
        <LinearGradient colors={[t.verre.reflet, sansAlpha(t.verre.reflet)]} locations={[0, 0.38]} style={StyleSheet.absoluteFill} />
      </View>
      {children}
    </View>
  );
}

export function Ecran({
  children,
  defiler,
  style,
  onglet,
  pied,
  rafraichir,
}: {
  children: ReactNode;
  defiler?: boolean;
  style?: StyleProp<ViewStyle>;
  /** Tab screen: leaves room for the floating tab bar. */
  onglet?: boolean;
  /** Buttons pinned to the bottom of the screen. */
  pied?: ReactNode;
  rafraichir?: { actif: boolean; lancer: () => void };
}) {
  const t = useTheme();
  const bas = onglet ? { paddingBottom: MARGE_ONGLETS } : null;
  const contenu = defiler ? (
    <ScrollView
      contentContainerStyle={[styles.contenu, bas, style]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      refreshControl={rafraichir && <RefreshControl refreshing={rafraichir.actif} onRefresh={rafraichir.lancer} tintColor={t.accent} />}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.contenu, { flex: 1 }, bas, style]}>{children}</View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: t.fond }}>
      <Fond />
      <SafeAreaView style={{ flex: 1 }} edges={onglet ? ['top'] : ['top', 'bottom']}>
        {contenu}
        {pied && <View style={styles.pied}>{pied}</View>}
      </SafeAreaView>
    </View>
  );
}

export function Titre({ children, centre, taille = 32 }: { children: ReactNode; centre?: boolean; taille?: number }) {
  const t = useTheme();
  return <Text style={[styles.titre, { color: t.texte, fontSize: taille, lineHeight: Math.round(taille * 1.18) }, centre && { textAlign: 'center' }]}>{children}</Text>;
}

/** Small uppercase label above a title or a group (iOS section header). */
export function Surtitre({ children, centre, couleur }: { children: ReactNode; centre?: boolean; couleur?: string }) {
  const t = useTheme();
  return <Text style={[styles.surtitre, { color: couleur ?? t.texteDoux }, centre && { textAlign: 'center' }]}>{children}</Text>;
}

export function Texte({
  children,
  doux,
  centre,
  couleur,
  gras,
  taille,
}: {
  children: ReactNode;
  doux?: boolean;
  centre?: boolean;
  couleur?: string;
  gras?: boolean;
  taille?: number;
}) {
  const t = useTheme();
  return (
    <Text
      style={[
        styles.texte,
        { color: couleur ?? (doux ? t.texteDoux : t.texte) },
        centre && { textAlign: 'center' },
        gras && { fontWeight: '600' },
        taille ? { fontSize: taille, lineHeight: Math.round(taille * 1.35) } : null,
      ]}
    >
      {children}
    </Text>
  );
}

type Variante = 'principal' | 'secondaire' | 'danger' | 'discret';

export function Bouton({
  titre,
  onPress,
  variante = 'principal',
  chargement,
  desactive,
  icone,
}: {
  titre: string;
  onPress: () => void;
  variante?: Variante;
  chargement?: boolean;
  desactive?: boolean;
  icone?: NomIcone;
}) {
  const t = useTheme();
  const couleur = variante === 'principal' ? '#fff' : variante === 'danger' ? t.probleme : t.accent;
  const interieur = chargement ? (
    <ActivityIndicator color={couleur} />
  ) : (
    <View style={styles.boutonLigne}>
      {icone && <Icone nom={icone} taille={21} couleur={couleur} />}
      <Text style={[styles.boutonTexte, { color: couleur }]} numberOfLines={2}>
        {titre}
      </Text>
    </View>
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!(desactive || chargement) }}
      disabled={desactive || chargement}
      onPress={() => {
        if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onPress();
      }}
      style={({ pressed }) => [{ opacity: desactive ? 0.45 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] }]}
    >
      {variante === 'principal' ? (
        <LinearGradient colors={t.degradeAccent} {...DIAGONALE} style={[styles.bouton, { boxShadow: `0 8px 20px ${alpha(t.accent, 0.34)}` }]}>
          {interieur}
        </LinearGradient>
      ) : variante === 'discret' ? (
        <View style={styles.bouton}>{interieur}</View>
      ) : (
        <Verre liquide rayon={999} ombre={false} teinte={variante === 'danger' ? alpha(t.probleme, 0.1) : undefined} style={styles.bouton}>
          {interieur}
        </Verre>
      )}
    </Pressable>
  );
}

export function Carte({ children, style, teinte }: { children: ReactNode; style?: StyleProp<ViewStyle>; teinte?: string }) {
  return (
    <Verre teinte={teinte} style={[styles.carte, style]}>
      {children}
    </Verre>
  );
}

const ICONE_TON: Record<Ton, NomIcone> = {
  ok: 'checkmark-circle',
  attente: 'cloud-offline',
  probleme: 'alert-circle',
  accent: 'information-circle',
  neutre: 'information-circle',
};

/** Inline message: tinted glass, coloured icon, readable text. */
export function Bandeau({ texte, detail, ton, icone }: { texte: string; detail?: string; ton: Ton; icone?: NomIcone }) {
  const t = useTheme();
  const c = couleurTon(t, ton);
  return (
    <Verre rayon={18} ombre={false} teinte={alpha(c, t.sombre ? 0.18 : 0.12)} style={styles.bandeau}>
      <Icone nom={icone ?? ICONE_TON[ton]} taille={24} couleur={c} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.bandeauTexte, { color: t.texte }]}>{texte}</Text>
        {detail && <Text style={[styles.texte, { color: t.texteDoux, fontSize: 15 }]}>{detail}</Text>}
      </View>
    </Verre>
  );
}

/** Status pill with a dot. */
export function Puce({ texte, ton, icone, centre }: { texte: string; ton: Ton; icone?: NomIcone; centre?: boolean }) {
  const t = useTheme();
  const c = couleurTon(t, ton);
  return (
    <View style={[styles.puce, { backgroundColor: alpha(c, t.sombre ? 0.22 : 0.13) }, centre && { alignSelf: 'center' }]}>
      {icone ? <Icone nom={icone} taille={15} couleur={c} /> : <View style={[styles.point, { backgroundColor: c }]} />}
      <Text style={[styles.puceTexte, { color: c }]} numberOfLines={1}>
        {texte}
      </Text>
    </View>
  );
}

/** Big round icon on a glass ring (screen heroes). */
export function Medaillon({ nom, ton = 'accent', taille = 96 }: { nom: NomIcone; ton?: Ton; taille?: number }) {
  const t = useTheme();
  const anneau = taille + 24;
  return (
    <View style={{ alignItems: 'center' }}>
      <Verre liquide rayon={anneau / 2} style={{ width: anneau, height: anneau, alignItems: 'center', justifyContent: 'center' }}>
        <LinearGradient
          colors={degradeTon(t, ton)}
          {...DIAGONALE}
          style={{ width: taille, height: taille, borderRadius: taille / 2, alignItems: 'center', justifyContent: 'center', boxShadow: `0 10px 26px ${alpha(couleurTon(t, ton), 0.4)}` }}
        >
          <Icone nom={nom} taille={taille * 0.46} couleur="#fff" />
        </LinearGradient>
      </Verre>
    </View>
  );
}

/** Initials in a gradient circle. */
export function Avatar({ nom, taille = 44 }: { nom: string; taille?: number }) {
  const t = useTheme();
  const initiales = nom
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((m) => m[0]!.toUpperCase())
    .join('');
  return (
    <LinearGradient colors={t.degradeAccent} {...DIAGONALE} style={{ width: taille, height: taille, borderRadius: taille / 2, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: t.verre.bord }}>
      <Text style={{ color: '#fff', fontSize: taille * 0.38, fontWeight: '700' }}>{initiales}</Text>
    </LinearGradient>
  );
}

/** Rounded square with a tinted icon (list rows). */
export function Pastille({ nom, ton = 'accent', taille = 40 }: { nom: NomIcone; ton?: Ton; taille?: number }) {
  const t = useTheme();
  const c = couleurTon(t, ton);
  return (
    <View style={{ width: taille, height: taille, borderRadius: taille * 0.3, alignItems: 'center', justifyContent: 'center', backgroundColor: alpha(c, t.sombre ? 0.22 : 0.12) }}>
      <Icone nom={nom} taille={taille * 0.52} couleur={c} />
    </View>
  );
}

/** Same tile with a language code (FR, NL…) instead of an icon: no flag emojis. */
export function PastilleLangue({ code, taille = 40 }: { code: string; taille?: number }) {
  const t = useTheme();
  return (
    <View style={{ width: taille, height: taille, borderRadius: taille * 0.3, alignItems: 'center', justifyContent: 'center', backgroundColor: alpha(t.accent, t.sombre ? 0.22 : 0.12) }}>
      <Text style={{ color: t.accent, fontSize: taille * 0.36, fontWeight: '800', letterSpacing: 0.5 }}>{code.toUpperCase()}</Text>
    </View>
  );
}

/** One row of a grouped list. */
export function Ligne({
  titre,
  sousTitre,
  gauche,
  droite,
  onPress,
  chevron,
  couleurTitre,
}: {
  titre: string;
  sousTitre?: string | null;
  gauche?: ReactNode;
  droite?: ReactNode;
  onPress?: () => void;
  chevron?: boolean;
  couleurTitre?: string;
}) {
  const t = useTheme();
  const corps = (
    <>
      {gauche}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.ligneTitre, { color: couleurTitre ?? t.texte }]}>{titre}</Text>
        {sousTitre ? <Text style={[styles.ligneSous, { color: t.texteDoux }]}>{sousTitre}</Text> : null}
      </View>
      {droite}
      {chevron && <Icone nom="chevron-forward" taille={20} couleur={t.texteDoux} />}
    </>
  );
  if (!onPress) return <View style={styles.ligne}>{corps}</View>;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.ligne, pressed && { backgroundColor: alpha(t.accent, 0.08) }]}>
      {corps}
    </Pressable>
  );
}

/** Inset grouped list (iOS): one glass card, rows separated by hairlines. */
export function Groupe({ children, titre }: { children: ReactNode; titre?: string }) {
  const t = useTheme();
  const lignes = Children.toArray(children).filter(Boolean);
  return (
    <View style={{ gap: 8 }}>
      {titre && <View style={{ paddingHorizontal: 6 }}><Surtitre>{titre}</Surtitre></View>}
      <Verre>
        <View style={{ borderRadius: 22, overflow: 'hidden' }}>
          {lignes.map((l, i) => (
            <Fragment key={i}>
              {i > 0 && <View style={[styles.separateur, { backgroundColor: t.sombre ? 'rgba(140,180,255,0.14)' : 'rgba(31,107,255,0.10)' }]} />}
              {l}
            </Fragment>
          ))}
        </View>
      </Verre>
    </View>
  );
}

/** Activation progress: one segment per step. */
export function Progression({ etape, total = 7 }: { etape: number; total?: number }) {
  const t = useTheme();
  return (
    <View style={styles.progression} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: total, now: etape }}>
      {Array.from({ length: total }, (_, i) => (
        <View key={i} style={[styles.segment, { backgroundColor: i < etape ? t.accent : alpha(t.texteDoux, 0.22) }]} />
      ))}
    </View>
  );
}

export const Espace = ({ h = 16, flex }: { h?: number; flex?: boolean }) => <View style={flex ? { flex: 1 } : { height: h }} />;

export const styles = StyleSheet.create({
  contenu: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 20, gap: 14 },
  pied: { paddingHorizontal: 20, paddingBottom: 12, gap: 10 },
  // Web: a positioned layer paints above static siblings (TextInput), so push it behind.
  coque: { overflow: 'hidden', borderWidth: 1, ...(Platform.OS === 'web' ? { zIndex: -1 } : null) },
  titre: { fontWeight: '800', letterSpacing: -0.6 },
  surtitre: { fontSize: 13, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase' },
  texte: { fontSize: 17, lineHeight: 24 },
  bouton: { minHeight: TAILLE_TACTILE, borderRadius: 999, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  boutonLigne: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  boutonTexte: { fontSize: 17, fontWeight: '700', textAlign: 'center' },
  carte: { padding: 18, gap: 8 },
  bandeau: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  bandeauTexte: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
  puce: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', borderRadius: 999, paddingVertical: 6, paddingHorizontal: 12 },
  point: { width: 8, height: 8, borderRadius: 4 },
  puceTexte: { fontSize: 14, fontWeight: '700' },
  ligne: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 10 },
  ligneTitre: { fontSize: 17, fontWeight: '600' },
  ligneSous: { fontSize: 14, lineHeight: 19 },
  separateur: { height: StyleSheet.hairlineWidth * 2, marginLeft: 16 },
  progression: { flexDirection: 'row', gap: 6 },
  segment: { flex: 1, height: 5, borderRadius: 3 },
});
