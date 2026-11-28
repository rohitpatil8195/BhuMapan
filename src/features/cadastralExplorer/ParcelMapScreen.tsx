import React, {useCallback, useMemo, useRef, useState} from 'react';
import {Alert, Linking, Platform, Pressable, StyleSheet, Text, View} from 'react-native';
import {Camera, GeoJSONSource, Layer, Map, type CameraRef, type LngLat, type LngLatBounds} from '@maplibre/maplibre-react-native';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {ParcelFeature} from '../../types/cadastral';
import type {RootStackParamList} from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'ParcelMap'>;
type MapViewMode = 'street' | 'satellite' | 'boundary';
const MAP_STYLES: Record<MapViewMode, string | object> = {
  street: 'https://demotiles.maplibre.org/style.json',
  satellite: {version:8, sources:{satellite:{type:'raster',tiles:['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],tileSize:256,attribution:'Esri World Imagery'}}, layers:[{id:'satellite',type:'raster',source:'satellite'}]},
  boundary: {version:8, sources:{}, layers:[{id:'background',type:'background',paint:{'background-color':'#e5ede8'}}]},
};
function sourceAreaAcres(feature: ParcelFeature): number | null {const value = Number(feature.properties.area); return Number.isFinite(value) && value >= 0 ? value : null;}
function ringsFor(feature: ParcelFeature): LngLat[][] {const coordinates = feature.geometry.coordinates; const polygons = feature.geometry.type === 'Polygon' ? [coordinates as number[][][]] : coordinates as number[][][][]; return polygons.flatMap(polygon => polygon.slice(0, 1)).map(ring => ring.filter(([longitude, latitude]) => Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180).map(([longitude, latitude]) => [longitude, latitude]));}
function boundsFor(points: LngLat[]): LngLatBounds | null {if (points.length < 2) return null; const longitudes = points.map(([longitude]) => longitude); const latitudes = points.map(([, latitude]) => latitude); return [Math.min(...longitudes), Math.min(...latitudes), Math.max(...longitudes), Math.max(...latitudes)];}
function destinationFor(bounds: LngLatBounds | null): LngLat | null {if (!bounds) return null; const [west, south, east, north] = bounds; return [(west + east) / 2, (south + north) / 2];}

export function ParcelMapScreen({route}: Props) {
  const camera = useRef<CameraRef>(null); const {parcel} = route.params;
  const [mapViewMode, setMapViewMode] = useState<MapViewMode>('street');
  const rings = useMemo(() => ringsFor(parcel), [parcel]); const bounds = useMemo(() => boundsFor(rings.flat()), [rings]);
  const destination = useMemo(() => destinationFor(bounds), [bounds]);
  const areaAcres = useMemo(() => sourceAreaAcres(parcel), [parcel]); const areaHectares = areaAcres === null ? null : areaAcres * 0.40468564224;
  const fitBoundary = useCallback((animated: boolean) => {if (bounds) camera.current?.fitBounds(bounds, {padding:{top:100,right:60,bottom:120,left:60}, duration:animated ? 350 : 0});}, [bounds]);
  const navigateToParcel = useCallback(async () => {
    if (!destination) {Alert.alert('Directions unavailable', 'This parcel does not include a valid destination coordinate.'); return;}
    const [longitude, latitude] = destination;
    const url = Platform.OS === 'ios' ? `http://maps.apple.com/?daddr=${latitude},${longitude}&dirflg=d` : `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}&travelmode=driving`;
    try {await Linking.openURL(url);} catch {Alert.alert('Could not open Maps', 'Please install or enable a maps application and try again.');}
  }, [destination]);
  const p = parcel.properties;
  return <View style={styles.page}><Map mapStyle={MAP_STYLES[mapViewMode] as never} style={StyleSheet.absoluteFill} onDidFinishLoadingMap={() => fitBoundary(false)}><Camera ref={camera} initialViewState={{center:[75.7139,19.7515],zoom:7}}/><GeoJSONSource id="selected-parcel" data={parcel as unknown as GeoJSON.Feature}><Layer id="selected-parcel-fill" type="fill" paint={{'fill-color':'#f2b233','fill-opacity':0.45}}/><Layer id="selected-parcel-outline" type="line" paint={{'line-color':'#9b4f00','line-width':3}}/></GeoJSONSource></Map><View style={styles.viewSwitcher}>{([['street','Street'],['satellite','Satellite'],['boundary','Boundary']] as const).map(([mode,label]) => <Pressable key={mode} onPress={() => setMapViewMode(mode)} style={[styles.viewButton,mapViewMode===mode&&styles.viewButtonActive]}><Text style={[styles.viewButtonText,mapViewMode===mode&&styles.viewButtonTextActive]}>{label}</Text></Pressable>)}</View><View style={styles.banner}><View style={styles.bannerTop}><View><Text style={styles.badgeText}>SELECTED PARCEL</Text><Text style={styles.title}>Gat / Gut {p.PIN ?? '—'}</Text></View>{areaHectares !== null && <View style={styles.areaBox}><Text style={styles.areaLabel}>AREA</Text><Text style={styles.areaValue}>{areaHectares.toFixed(2)} ha</Text></View>}</View><Text numberOfLines={1} style={styles.place}>{[p.VIL_NAME, p.THENAME, p.DTENAME].filter(Boolean).join(' · ') || 'Maharashtra cadastral boundary'}</Text><View style={styles.actions}><Pressable onPress={() => fitBoundary(true)} style={styles.action}><Text style={styles.actionText}>Fit boundary</Text></Pressable><Pressable disabled={!destination} onPress={navigateToParcel} style={styles.action}><Text style={styles.actionText}>Navigate</Text></Pressable></View></View><View style={styles.notice}><Text style={styles.noticeText}>Reference geometry only · not a certified land record</Text></View></View>;
}

const styles = StyleSheet.create({page:{flex:1,backgroundColor:'#dce6df'},viewSwitcher:{position:'absolute',top:55,right:12,flexDirection:'row',backgroundColor:'#fff',borderRadius:11,padding:3,shadowColor:'#000',shadowOpacity:.15,shadowRadius:6,elevation:4},viewButton:{paddingHorizontal:9,paddingVertical:7,borderRadius:8},viewButtonActive:{backgroundColor:'#176948'},viewButtonText:{fontSize:11,fontWeight:'800',color:'#587068'},viewButtonTextActive:{color:'#fff'},banner:{position:'absolute',left:16,right:16,bottom:12,backgroundColor:'#fff',borderRadius:15,padding:12,shadowColor:'#000',shadowOpacity:.16,shadowRadius:10,elevation:6},bannerTop:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},badgeText:{fontSize:9,fontWeight:'900',color:'#2c7652',letterSpacing:.8},title:{fontSize:18,fontWeight:'900',color:'#173b2c',marginTop:2},place:{fontSize:12,color:'#61776c',marginTop:5},areaBox:{backgroundColor:'#eef7ef',borderRadius:9,paddingHorizontal:10,paddingVertical:6,alignItems:'flex-end'},areaLabel:{fontSize:9,fontWeight:'900',letterSpacing:.7,color:'#46805c'},areaValue:{fontSize:15,fontWeight:'900',color:'#1f5438',marginTop:1},actions:{flexDirection:'row',gap:16,marginTop:5},action:{paddingVertical:4},actionText:{fontSize:13,fontWeight:'800',color:'#18704b'},notice:{position:'absolute',top:12,left:12,backgroundColor:'rgba(19,48,35,.82)',borderRadius:14,paddingHorizontal:12,paddingVertical:7},noticeText:{color:'#fff',fontSize:11,fontWeight:'700'}});
