import React from 'react';
import {Pressable, Text, View} from 'react-native';
import {appStyles as styles} from '../app/styles';
export type AppTab = 'home' | 'explorer' | 'calculator' | 'chainAane';
const tabs: ReadonlyArray<{key: AppTab; label: string; symbol: string}> = [{key: 'home', label: 'Home', symbol: '⌂'}, {key: 'explorer', label: 'Explorer', symbol: '⌖'}, {key: 'calculator', label: 'Area', symbol: '▤'}, {key: 'chainAane', label: 'साखळी + आणे', symbol: '⇄'}];
export function AppTabs({activeTab, onSelect, bottomInset}: {activeTab: AppTab; onSelect: (tab: AppTab) => void; bottomInset: number}) {return <View style={[styles.tabs, {paddingBottom: Math.max(8, bottomInset)}]}>{tabs.map(tab => {const active = activeTab === tab.key; return <Pressable key={tab.key} accessibilityRole="tab" accessibilityState={{selected: active}} accessibilityLabel={tab.label} onPress={() => onSelect(tab.key)} style={styles.tab}><Text style={[styles.tabIcon, active && styles.tabIconActive]}>{tab.symbol}</Text><Text numberOfLines={1} style={[styles.tabText, active && styles.tabActive]}>{tab.label}</Text></Pressable>;})}</View>}
