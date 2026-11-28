import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View} from 'react-native';
import {SelectField} from '../../components/SelectField';
import {mahaParcelApi} from '../../services/api/mahaParcelApi';
import type {CatalogItem, ParcelFeature} from '../../types/cadastral';

export function CadastralExplorerScreen({onParcelPress}: {onParcelPress: (parcel: ParcelFeature) => void}) {
  const [districts, setDistricts] = useState<CatalogItem[]>([]);
  const [talukas, setTalukas] = useState<CatalogItem[]>([]);
  const [villages, setVillages] = useState<CatalogItem[]>([]);
  const [district, setDistrict] = useState(''); const [taluka, setTaluka] = useState(''); const [village, setVillage] = useState('');
  const [parcels, setParcels] = useState<ParcelFeature[]>([]); const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true); const [message, setMessage] = useState('Connecting to MRSAC cadastral data…');

  const fail = (error: unknown) => {setMessage((error as Error).message); Alert.alert('Cadastral data unavailable', (error as Error).message);};
  useEffect(() => {mahaParcelApi.districts().then(rows => {setDistricts(rows); setMessage(`${rows.length} districts available`);}).catch(fail).finally(() => setLoading(false));}, []);
  const chooseDistrict = useCallback(async (item: CatalogItem) => {setDistrict(item.id); setTaluka(''); setVillage(''); setVillages([]); setParcels([]); setMessage('Loading talukas…'); try {const rows = await mahaParcelApi.talukas(item.id); setTalukas(rows); setMessage(`${rows.length} talukas found`);} catch (e) {fail(e);}}, []);
  const chooseTaluka = useCallback(async (item: CatalogItem) => {setTaluka(item.id); setVillage(''); setParcels([]); setMessage('Loading villages…'); try {const rows = await mahaParcelApi.villages(district, item.id); setVillages(rows); setMessage(`${rows.length} villages found`);} catch (e) {fail(e);}}, [district]);
  const chooseVillage = useCallback(async (item: CatalogItem) => {setVillage(item.id); setParcels([]); setLoading(true); setMessage(`Loading ${item.name} boundaries…`); try {const response = await mahaParcelApi.plots(district, taluka, item.id); if (response.type !== 'FeatureCollection' || !Array.isArray(response.features)) throw new Error('The service returned invalid parcel data.'); setParcels(response.features); setMessage(`${response.features.length.toLocaleString('en-IN')} parcel boundaries loaded`);} catch (e) {fail(e);} finally {setLoading(false);}}, [district, taluka]);
  const shown = useMemo(() => parcels.filter(p => String(p.properties.PIN ?? '').toLowerCase().includes(query.trim().toLowerCase())), [parcels, query]);
  return <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
    <Text style={styles.eyebrow}>MRSAC DATA API · WGS 84</Text><Text style={styles.title}>Cadastral Explorer</Text><Text style={styles.subtitle}>Select a village to retrieve its parcel boundaries.</Text>
    <View style={styles.card}>
      <SelectField label="District" placeholder="Select district" value={district} options={districts} disabled={loading && !districts.length} onChange={chooseDistrict}/>
      <SelectField label="Taluka" placeholder="Select taluka" value={taluka} options={talukas} disabled={!district} onChange={chooseTaluka}/>
      <SelectField label="Village" placeholder="Select village" value={village} options={villages} disabled={!taluka} onChange={chooseVillage}/>
      <View style={styles.status}><View style={styles.dot}/><Text style={styles.statusText}>{message}</Text>{loading && <ActivityIndicator color="#176948" size="small"/>}</View>
    </View>
    {parcels.length > 0 && <View style={styles.card}><Text style={styles.sectionTitle}>Loaded parcels</Text><TextInput value={query} onChangeText={setQuery} placeholder="Search Gat / Gut / survey PIN" placeholderTextColor="#7b8d85" style={styles.search}/><Text style={styles.count}>{shown.length.toLocaleString('en-IN')} shown</Text>{shown.slice(0, 60).map((parcel, index) => <ParcelRow key={`${parcel.properties.PIN ?? 'parcel'}-${index}`} parcel={parcel} onPress={onParcelPress}/>)
      }{shown.length > 60 && <Text style={styles.notice}>Showing the first 60 results. Refine your search to narrow the list.</Text>}</View>}
    <Text style={styles.disclaimer}>Cadastral geometry is supplied by the public MRSAC data service and is not a certified land record. Verify measurements and ownership with the competent authority.</Text>
  </ScrollView>;
}

function ParcelRow({parcel, onPress}: {parcel: ParcelFeature; onPress: (parcel: ParcelFeature) => void}) {const p = parcel.properties; return <Pressable onPress={() => onPress(parcel)} style={styles.parcel}><View><Text style={styles.pin}>Gat / Gut {p.PIN ?? '—'}</Text><Text style={styles.location}>{[p.DTENAME, p.THENAME, p.VIL_NAME].filter(Boolean).join(' · ') || 'Source attributes available'}</Text></View><Text style={styles.arrow}>›</Text></Pressable>;}

const styles = StyleSheet.create({page:{padding:20,paddingBottom:42,backgroundColor:'#f5f8f6',flexGrow:1},eyebrow:{fontSize:11,fontWeight:'800',letterSpacing:1.2,color:'#397359',marginTop:8},title:{fontSize:31,fontWeight:'900',color:'#143b2a',marginTop:5},subtitle:{color:'#5d7068',fontSize:15,lineHeight:22,marginTop:5},card:{backgroundColor:'#fff',borderRadius:18,padding:16,marginTop:20,shadowColor:'#1f3b2d',shadowOpacity:.07,shadowRadius:12,elevation:2},status:{flexDirection:'row',alignItems:'center',gap:8,marginTop:18,paddingTop:14,borderTopWidth:1,borderColor:'#edf1ee'},dot:{width:8,height:8,borderRadius:5,backgroundColor:'#36a36a'},statusText:{color:'#52665d',fontSize:13,flex:1},sectionTitle:{fontSize:18,fontWeight:'800',color:'#173b2c'},search:{borderWidth:1,borderColor:'#d7e1dd',borderRadius:11,height:47,paddingHorizontal:13,marginTop:13,color:'#203a2e'},count:{fontSize:12,fontWeight:'700',color:'#5e776b',marginTop:13},parcel:{paddingVertical:14,borderBottomWidth:1,borderColor:'#edf1ee',flexDirection:'row',alignItems:'center',justifyContent:'space-between'},pin:{fontWeight:'800',color:'#1b4732',fontSize:15},location:{color:'#698078',fontSize:12,marginTop:3,maxWidth:280},arrow:{fontSize:30,color:'#3a7d5b'},notice:{fontSize:12,color:'#6d7c76',paddingTop:14},disclaimer:{color:'#63726c',fontSize:12,lineHeight:18,margin:20}});
