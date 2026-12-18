import React, {useState} from 'react';
import {Text, View} from 'react-native';
import {NavigationContainer} from '@react-navigation/native';
import {createNativeStackNavigator, type NativeStackScreenProps} from '@react-navigation/native-stack';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {appStyles as styles} from '../app/styles';
import {CadastralExplorerScreen} from '../features/cadastralExplorer/CadastralExplorerScreen';
import ParcelMapScreen from '../features/cadastralExplorer/ParcelMapScreen';
import {VillageMapScreen} from '../features/cadastralExplorer/VillageMap/VillageMapScreen';
import {AreaCalculatorScreen} from '../features/calculators/AreaCalculatorScreen';
import {ChainAaneComparisonScreen} from '../features/chainAaneComparison/screens/ChainAaneComparisonScreen';
import {DashboardScreen} from '../features/dashboard/DashboardScreen';
import {AppTabs, type AppTab} from './AppTabs';
import type {RootStackParamList} from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();
type MainProps = NativeStackScreenProps<RootStackParamList, 'Main'>;

export function AppNavigator() {
  return <NavigationContainer><Stack.Navigator><Stack.Screen name="Main" component={MainScreen} options={{headerShown: false}}/><Stack.Screen name="ParcelMap" component={ParcelMapScreen} options={({route}) => ({title: `Gat / Gut ${route.params?.parcel?.properties?.PIN ?? 'Parcel'}`, headerBackTitle: 'Explorer', headerTintColor: '#176948', headerShadowVisible: false})}/><Stack.Screen name="VillageMap" component={VillageMapScreen} options={({route}) => ({title: route.params?.villageName ? `${route.params.villageName} Map` : 'Village Map', headerBackTitle: 'Explorer', headerTintColor: '#176948', headerShadowVisible: false})}/></Stack.Navigator></NavigationContainer>;
}

function MainScreen({navigation}: MainProps) {
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const insets = useSafeAreaInsets();
  const content = activeTab === 'home' ? <DashboardScreen onNavigate={setActiveTab}/> : activeTab === 'explorer' ? <CadastralExplorerScreen onParcelPress={parcel => navigation.navigate('ParcelMap', {parcel})} onVillageMapPress={params => navigation.navigate('VillageMap', params)}/> : activeTab === 'calculator' ? <AreaCalculatorScreen/> : <ChainAaneComparisonScreen/>;
  return <View style={styles.container}><View style={[styles.header, {paddingTop: insets.top + 10}]}><Text style={styles.brand}>भूमापन <Text style={styles.brandLight}>BHUMAPAN</Text></Text><Text style={styles.tagline}>अचूक मोजणी. सोपे गणित.</Text></View>{content}<AppTabs activeTab={activeTab} onSelect={setActiveTab} bottomInset={insets.bottom}/></View>;
}
