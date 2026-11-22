import React, { useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text as NativeText, View, type TextProps, useWindowDimensions } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { isLoaded, useFonts } from 'expo-font';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import workspaces from './workspaces.json';
import { RainbowLoader } from './rainbow-loader';
import { SearchField } from './search-field';
import { workspaceTheme as theme } from './workspace-theme';

const fonts = { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold };
const fontWeights: Record<string, keyof typeof fonts> = {
  '400': 'Inter_400Regular', '500': 'Inter_500Medium', '600': 'Inter_600SemiBold', '700': 'Inter_700Bold',
};
const tabs = [
  { label: 'Today', icon: 'grid-outline' },
  { label: 'Workspace', icon: 'apps-outline' },
  { label: 'Inbox', icon: 'chatbubble-ellipses-outline' },
  { label: 'You', icon: 'person-outline' },
] as const;
const messages = [
  ['Parent–teacher conversations', 'School office · Today', 'Join us on 18 November for conversations about your child’s progress. Booking will open through the school office.'],
  ['A week of discovery', 'Learning team · Yesterday', 'This week, students will explore everyday mathematics and share their discoveries in class.'],
];
const event = {
  title: 'Parent–teacher conversations',
  subtitle: '18 November · Greenfield School',
  body: 'Meet your school community and talk about progress and goals. Appointment booking will be available when your school connects its calendar.',
};
type Tab = typeof tabs[number]['label'];
type IconName = React.ComponentProps<typeof Ionicons>['name'];
type Detail = { title: string; subtitle: string; body: string; task?: number };
const moduleIcons: IconName[] = ['book-outline', 'calendar-outline', 'card-outline', 'bus-outline', 'ribbon-outline', 'document-text-outline', 'people-outline', 'checkmark-circle-outline'];

function Text({ style, ...props }: TextProps) {
  const weight = StyleSheet.flatten(style)?.fontWeight ?? '400';
  const font = fontWeights[String(weight)] ?? 'Inter_400Regular';
  return <NativeText {...props} style={isLoaded(font) ? [style, { fontFamily: font, fontWeight: 'normal' }] : style}/>;
}

function Icon({ name, size = 18, color = theme.muted }: { name: IconName; size?: number; color?: string }) {
  return <Ionicons name={name} size={size} color={color} accessible={false}/>;
}

function Brand() {
  return <View style={s.brand}>
    <Image accessible={false} source={require('./brand-mark.png')} style={s.logo}/>
    <Text style={s.brandName}>Academy<Text style={s.wordmarkAccent}>OS</Text></Text>
  </View>;
}

function Button({ label, onPress, quiet = false }: { label: string; onPress: () => void; quiet?: boolean }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.button, quiet && s.buttonQuiet, pressed && s.pressed]}>
    <Text style={[s.buttonText, quiet && s.buttonQuietText]}>{label}</Text>
  </Pressable>;
}

function Row({ title, description, icon, onPress, topBorder = false, indicator, checked }: {
  title: string; description?: string; icon: IconName; onPress: () => void; topBorder?: boolean; indicator?: React.ReactNode; checked?: boolean;
}) {
  return <Pressable accessibilityRole={checked === undefined ? 'button' : 'radio'}
    accessibilityLabel={checked === undefined && description ? title + '. ' + description : title}
    accessibilityState={checked === undefined ? undefined : { checked }} onPress={onPress} style={({ pressed }) => [s.row, topBorder && s.rowDivider, pressed && s.pressed]}>
    <View style={s.rowIcon}><Icon name={icon}/></View>
    <View style={s.rowCopy}><Text style={s.rowTitle}>{title}</Text>{description && <Text style={s.meta}>{description}</Text>}</View>
    {indicator ?? <Icon name="chevron-forward" size={16}/>}
  </Pressable>;
}

function Sheet({ title, close, children }: { title: string; close: () => void; children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return <Modal visible animationType="none" transparent onRequestClose={close}>
    <View style={s.scrim}>
      <View style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]} accessibilityViewIsModal>
        <View style={s.sectionHead}>
          <Text accessibilityRole="header" style={s.heading}>{title}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Close dialog" onPress={close} style={s.iconButton}><Icon name="close"/></Pressable>
        </View>
        <ScrollView contentContainerStyle={s.sheetContent}>{children}</ScrollView>
      </View>
    </View>
  </Modal>;
}

function AppContent() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= 950;
  const [role, setRole] = useState(0);
  const [signedIn, setSignedIn] = useState(false);
  const [tab, setTab] = useState<Tab>('Today');
  const [picker, setPicker] = useState(false);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [query, setQuery] = useState('');
  const [completed, setCompleted] = useState<number[]>([]);
  const [read, setRead] = useState(false);
  const workspace = workspaces[role];
  const modules = workspace.modules.filter(module => module.toLowerCase().includes(query.trim().toLowerCase()));

  function chooseRole(index: number) {
    setRole(index);
    setPicker(false);
    setCompleted([]);
    setQuery('');
    setRead(false);
    setTab('Today');
  }

  function openModule(name: string) {
    setDetail({ title: name, subtitle: workspace.context, body: `${name} belongs to the ${workspace.name.toLowerCase()} workspace. This preview uses fictional records.` });
  }

  const taskList = <View style={s.card}>{workspace.tasks.map(([title, description, body], index) =>
    <Row key={title} title={title} description={completed.includes(index) ? 'Reviewed in this preview' : description}
      icon={completed.includes(index) ? 'checkmark-circle-outline' : 'document-text-outline'} topBorder={index > 0}
      onPress={() => setDetail({ title, subtitle: description, body, task: index })}/>,
  )}</View>;

  const nav = <View style={wide ? s.sidebarLinks : s.tabs}>
    {tabs.map(item => <Pressable key={item.label} accessibilityRole="tab" accessibilityLabel={item.label} accessibilityState={{ selected: tab === item.label }}
      onPress={() => setTab(item.label)} style={[wide ? s.sideTab : s.tab, tab === item.label && s.selected]}>
      <Icon name={item.icon} color={tab === item.label ? theme.accent : theme.muted}/>
      <Text style={[s.navLabel, tab === item.label && s.selectedLabel]}>{item.label}</Text>
    </Pressable>)}
  </View>;

  return <View style={[s.root, { paddingTop: insets.top }]}>
    <StatusBar style="dark"/>
    <View style={s.topbar}>
      <Brand/>
      {signedIn && <View style={s.actions}>
        <Pressable accessibilityRole="button" accessibilityLabel="Switch workspace" onPress={() => setPicker(true)} style={s.switcher}>
          <Text numberOfLines={1} style={s.navLabel}>{workspace.name}</Text><Icon name="chevron-down" size={14}/>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Open inbox" onPress={() => setTab('Inbox')} style={s.iconButton}>
          <Icon name="notifications-outline"/>{!read && <View style={s.dot}/>}
        </Pressable>
      </View>}
    </View>
    {!signedIn ? <ScrollView contentContainerStyle={s.welcome}>
      <View style={[s.card, s.welcomeCard]}>
        <Text accessibilityRole="header" style={s.heading}>AcademyOS preview</Text>
        <Text style={s.meta}>Explore Greenfield School with fictional records.</Text>
        <Row title={workspace.name} description="Change preview role" icon="school-outline" onPress={() => setPicker(true)}/>
        <Button label="Explore the demo" onPress={() => setSignedIn(true)}/>
      </View>
    </ScrollView> : <View style={s.frame}>
      {wide && <View style={s.sidebar}><Text style={s.sidebarHeading}>Greenfield School</Text>{nav}
        <View style={s.sidebarDetails}>{workspace.modules.map((module, index) => <Row key={module} title={module} icon={moduleIcons[index % moduleIcons.length]} onPress={() => openModule(module)}/>)}</View>
      </View>}
      <View style={s.main}>
        <ScrollView key={tab} contentContainerStyle={s.content}>
          <View>
            <Text accessibilityRole="header" style={s.heading}>{tab === 'You' ? 'Your account' : tab}</Text>
            <Text style={s.meta}>{tab === 'Inbox' ? (read ? 'You’re all caught up.' : 'One new message from your school.') : workspace.context}</Text>
          </View>
          {tab === 'Today' && <>
            <View style={s.metrics}>
              <View style={[s.card, s.metric]}><Text style={s.meta}>{workspace.metricLabel}</Text><Text style={s.metricValue}>{workspace.metric}</Text></View>
              <View style={[s.card, s.metric]}><Text style={s.meta}>Open tasks</Text><Text style={s.metricValue}>{workspace.tasks.length - completed.length}</Text></View>
            </View>
            <View style={s.section}>
              <Text accessibilityRole="header" style={s.sectionTitle}>Tasks requiring attention</Text>
              {taskList}
            </View>
            <View style={s.section}>
              <Text accessibilityRole="header" style={s.sectionTitle}>School calendar</Text>
              <View style={s.card}><Row title={event.title} description={event.subtitle} icon="calendar-outline" onPress={() => setDetail(event)}/></View>
            </View>
            <View style={s.section}>
              <View style={s.sectionHead}><Text accessibilityRole="header" style={s.sectionTitle}>Shortcuts</Text>
                <Pressable accessibilityRole="button" onPress={() => setTab('Workspace')}><Text style={s.link}>View all</Text></Pressable></View>
              <View style={s.card}>{workspace.modules.slice(0, 4).map((module, index) => <Row key={module} title={module} icon={moduleIcons[index]} topBorder={index > 0} onPress={() => openModule(module)}/>)}</View>
            </View>
          </>}
          {tab === 'Workspace' && <>
            <SearchField accessibilityLabel="Search workspace modules" placeholder="Search modules" value={query} onChangeText={setQuery}
              style={isLoaded('Inter_400Regular') ? { fontFamily: 'Inter_400Regular' } : undefined}/>
            {modules.length ? <View style={s.card}>{modules.map((module, index) => <Row key={module} title={module} icon={moduleIcons[index % moduleIcons.length]} topBorder={index > 0} onPress={() => openModule(module)}/>)}</View>
              : <Text style={s.meta}>No matching modules. Try another search.</Text>}
            <View style={s.section}><Text accessibilityRole="header" style={s.sectionTitle}>Current tasks</Text>{taskList}</View>
          </>}
          {tab === 'Inbox' && <View style={s.card}>{messages.map(([title, description, body], index) =>
            <Row key={title} title={title} description={description} icon="chatbubble-outline" topBorder={index > 0} onPress={() => {
              setRead(true);
              setDetail({ title, subtitle: description, body });
            }}/>,
          )}</View>}
          {tab === 'You' && <>
            <View style={[s.card, s.account]}><Text style={s.sectionTitle}>{workspace.person} · {workspace.name}</Text>
              <Text style={s.meta}>Greenfield School · Academic year 2026–27</Text></View>
            <Button label="Explore another workspace" onPress={() => setPicker(true)} quiet/>
            <Button label="Return to welcome" onPress={() => { setSignedIn(false); setTab('Today'); }} quiet/>
            <Text style={s.meta}>Illustrative data. Sign-in and school services require a connected account.</Text>
          </>}
          <Text style={s.meta}>AcademyOS · Illustrative workspace</Text>
        </ScrollView>
        {!wide && <View style={[s.dock, { paddingBottom: Math.max(4, insets.bottom) }]}>{nav}</View>}
      </View>
    </View>}
    {picker && <Sheet title="Switch workspace" close={() => setPicker(false)}>
      <Text style={s.meta}>Choose a role to preview.</Text>
      <View style={s.card}>{workspaces.map((item, index) => <Row key={item.name} title={item.name} description={item.context} topBorder={index > 0}
        icon="person-outline" checked={index === role} onPress={() => chooseRole(index)} indicator={<Icon name={index === role ? 'checkmark-circle-outline' : 'ellipse-outline'} color={index === role ? theme.accent : theme.muted}/>}/>)}</View>
    </Sheet>}
    {detail && <Sheet title={detail.title} close={() => setDetail(null)}>
      <Text style={s.link}>{detail.subtitle}</Text>
      <Text style={s.body}>{detail.body}</Text>
      {detail.task !== undefined && <Button label={completed.includes(detail.task) ? 'Reviewed · Back to today' : 'Mark reviewed in preview'} onPress={() => {
        const task = detail.task;
        if (task !== undefined) setCompleted(previous => [...new Set([...previous, task])]);
        setDetail(null);
      }}/>}
      <Button label="Back to workspace" quiet onPress={() => setDetail(null)}/>
    </Sheet>}
  </View>;
}

export default function App() {
  const [loaded, error] = useFonts(fonts);
  if (!loaded && !error) return <View style={s.loading}><RainbowLoader/></View>;
  return <SafeAreaProvider><AppContent/></SafeAreaProvider>;
}

const s = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.background },
  root: { flex: 1, backgroundColor: theme.background },
  frame: { flex: 1, flexDirection: 'row' },
  main: { flex: 1, minWidth: 0, backgroundColor: theme.surface },
  topbar: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, gap: 10, backgroundColor: theme.surface, borderBottomWidth: 1, borderBottomColor: theme.line },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  logo: { width: 25, height: 25 },
  brandName: { fontSize: 16, fontWeight: '700', color: theme.ink, letterSpacing: -.5 },
  wordmarkAccent: { fontWeight: '700', color: '#6a3df0' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 },
  switcher: { flexDirection: 'row', alignItems: 'center', minHeight: 38, gap: 5, flexShrink: 1, paddingHorizontal: 8 },
  iconButton: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 6, backgroundColor: theme.subtle },
  dot: { position: 'absolute', width: 6, height: 6, borderRadius: 3, top: 7, right: 8, backgroundColor: theme.accent },
  welcome: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  welcomeCard: { width: '100%', maxWidth: 420, padding: 20, gap: 12 },
  content: { width: '100%', maxWidth: 1020, alignSelf: 'center', padding: 16, gap: 18 },
  heading: { fontSize: 22, fontWeight: '600', color: theme.ink, letterSpacing: -.5 },
  meta: { fontSize: 12, lineHeight: 18, color: theme.muted },
  body: { fontSize: 14, lineHeight: 21, color: theme.ink },
  section: { gap: 7 },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  sectionTitle: { fontSize: 15, fontWeight: '600', color: theme.ink },
  metrics: { flexDirection: 'row', gap: 8 },
  metric: { flex: 1, minWidth: 0, padding: 12, gap: 2 },
  metricValue: { fontSize: 25, fontWeight: '600', color: theme.ink },
  card: { backgroundColor: theme.surface, borderRadius: 7, borderWidth: 1, borderColor: theme.line, overflow: 'hidden' },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 10, paddingVertical: 7 },
  rowDivider: { borderTopWidth: 1, borderTopColor: theme.line },
  rowIcon: { width: 30, height: 30, borderRadius: 5, backgroundColor: theme.subtle, alignItems: 'center', justifyContent: 'center' },
  rowCopy: { flex: 1, minWidth: 0 },
  rowTitle: { fontSize: 13, fontWeight: '600', color: theme.ink },
  link: { color: theme.accent, fontSize: 12, fontWeight: '600' },
  account: { padding: 14, gap: 6 },
  button: { minHeight: 42, borderRadius: 5, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.accent, borderWidth: 1, borderColor: theme.accent },
  buttonQuiet: { backgroundColor: theme.surface, borderColor: theme.line },
  buttonText: { fontSize: 13, fontWeight: '600', color: '#fff' },
  buttonQuietText: { color: theme.ink },
  pressed: { opacity: .72 },
  dock: { borderTopWidth: 1, borderTopColor: theme.line, backgroundColor: theme.sidebar },
  tabs: { flexDirection: 'row', gap: 4, padding: 4 },
  tab: { flex: 1, minHeight: 47, alignItems: 'center', justifyContent: 'center', gap: 3, borderRadius: 5 },
  selected: { backgroundColor: theme.active },
  navLabel: { fontSize: 11, fontWeight: '600', color: theme.muted },
  selectedLabel: { color: theme.accent },
  sidebar: { width: 210, padding: 12, backgroundColor: theme.sidebar, borderRightWidth: 1, borderRightColor: theme.line },
  sidebarHeading: { fontSize: 14, fontWeight: '600', color: theme.ink, padding: 8 },
  sidebarLinks: { gap: 3, paddingVertical: 8 },
  sidebarDetails: { borderTopWidth: 1, borderTopColor: theme.line, paddingTop: 8 },
  sideTab: { flexDirection: 'row', alignItems: 'center', minHeight: 36, gap: 8, paddingHorizontal: 8, borderRadius: 5 },
  scrim: { flex: 1, backgroundColor: '#17263052', justifyContent: 'flex-end', alignItems: 'center' },
  sheet: { width: '100%', maxWidth: 560, maxHeight: '85%', borderTopLeftRadius: 12, borderTopRightRadius: 12, backgroundColor: theme.surface, padding: 16 },
  sheetContent: { gap: 12, paddingVertical: 16 },
});
