import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import MapView, {
  Marker,
  Polygon,
  Polyline,
  PROVIDER_GOOGLE,
} from 'react-native-maps';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../../navigation/types';
import { useVillageMapScreen } from './useVillageMapScreen';
import { styles } from './VillageMapScreen.styles';

type Props = NativeStackScreenProps<RootStackParamList, 'VillageMap'>;
const CURRENT_LOCATION_DELTA = 0.015;

function getPointLabel(index: number): string {
  let label = '';
  let value = index + 1;
  while (value > 0) {
    value -= 1;
    label = String.fromCharCode(65 + (value % 26)) + label;
    value = Math.floor(value / 26);
  }
  return label;
}

export function VillageMapScreen({ route }: Props) {
  const {
    mapRef,
    getPolygonCenter,
    setManualPoints,
    setIsManualDrawing,
    mapType,
    handleManualMapPress,
    currentLocation,
    scheduleViewportRefresh,
    fitVillage,
    isRegionChangingRef,
    setIsRegionChanging,
    pendingVisibleIdsRef,
    applyVisibleIds,
    pumpVillageQueue,
    polygonsToRender,
    isRegionChanging,
    isManualDrawing,
    selectedPlotId,
    setSelectedPlotId,
    setSelectedParcel,
    selectedPin,
    selectedAreaHectares,
    selectedParcel,
    manualPoints,
    moveManualPoint,
    manualAreaGuntha,
    manualAreaSqM,
    manualAreaSqFt,
    manualAreaAcres,
    manualAreaHectares,
    mapViewMode,
    setMapViewMode,
    titleText,
    placeText,
    totalParcels,
    visiblePolygons,
    zoomInWarning,
    polygonScenario,
    setPolygonScenario,
  } = useVillageMapScreen(route);

  return (
    <View style={styles.page}>
      <MapView
        ref={mapRef}
        provider={PROVIDER_GOOGLE}
        mapType={mapType}
        style={StyleSheet.absoluteFill}
        onPress={handleManualMapPress}
        showsUserLocation
        initialRegion={{
          latitude: currentLocation?.latitude ?? 19.7515,
          longitude: currentLocation?.longitude ?? 75.7139,
          latitudeDelta: currentLocation ? CURRENT_LOCATION_DELTA : 8,
          longitudeDelta: currentLocation ? CURRENT_LOCATION_DELTA : 8,
        }}
        onMapReady={() => {
          if (currentLocation) {
            mapRef.current?.animateToRegion(
              {
                latitude: currentLocation.latitude,
                longitude: currentLocation.longitude,
                latitudeDelta: CURRENT_LOCATION_DELTA,
                longitudeDelta: CURRENT_LOCATION_DELTA,
              },
              350,
            );
            scheduleViewportRefresh();
          } else {
            fitVillage(false);
            scheduleViewportRefresh();
          }
        }}
        onRegionChange={() => {
          isRegionChangingRef.current = true;
          setIsRegionChanging(true);
        }}
        onRegionChangeComplete={() => {
          isRegionChangingRef.current = false;
          setIsRegionChanging(false);

          const pending = pendingVisibleIdsRef.current;
          if (pending) {
            pendingVisibleIdsRef.current = null;
            applyVisibleIds(pending, true);
          }

          pumpVillageQueue();
          scheduleViewportRefresh();
        }}
      >
        {polygonsToRender.map(polygon => (
          <React.Fragment key={polygon.id}>
            <Polygon
              key={polygon.id}
              coordinates={polygon.outerRing}
              holes={polygon.holes.length ? polygon.holes : undefined}
              fillColor={
                isRegionChanging
                  ? 'rgba(125, 210, 146, 0.10)'
                  : 'rgba(125, 210, 146, 0.28)'
              }
              strokeColor={
                selectedPlotId === polygon.id ? '#0e5c2a' : '#1f7a3d'
              }
              strokeWidth={
                isRegionChanging ? 1 : selectedPlotId === polygon.id ? 2.6 : 1.4
              }
              // tappable={!isRegionChanging}
              // onPress={() => {
              //   if (isRegionChanging) {
              //     return;
              //   }
              //   setSelectedPlotId(polygon.id);
              //   setSelectedParcel(polygon.parcel);
              // }}
              tappable={!isRegionChanging && !isManualDrawing}
              onPress={() => {
                if (isRegionChanging || isManualDrawing) {
                  return;
                }

                setSelectedPlotId(polygon.id);
                setSelectedParcel(polygon.parcel);
              }}
            />
            <Marker
              key={`plot-label-${polygon.id}`}
              coordinate={getPolygonCenter(polygon.outerRing)}
              anchor={{ x: 0.5, y: 0.5 }}
              tracksViewChanges={true}
              tappable={false}
            >
              <View style={styles.plotLabel}>
                <Text style={styles.plotLabelText}>
                  {String(polygon.parcel.properties.PIN ?? '')}
                </Text>
              </View>
            </Marker>
          </React.Fragment>
        ))}

        {/* User-created survey points and boundary; independent of cadastral overlays. */}
        {manualPoints.map((point, index) => (
          <Marker
            key={`manual-survey-point-${index}`}
            coordinate={point}
            draggable
            anchor={{ x: 0.5, y: 0.5 }}
            tracksViewChanges
            onDragEnd={event =>
              moveManualPoint(index, event.nativeEvent.coordinate)
            }
          >
            <View style={styles.surveyMarker}>
              <Text style={styles.surveyMarkerText}>
                {getPointLabel(index)}
              </Text>
            </View>
          </Marker>
        ))}
        {manualPoints.length >= 2 && manualPoints.length < 3 && (
          <Polyline
            coordinates={manualPoints}
            strokeColor="#3478F6"
            strokeWidth={3}
          />
        )}
        {manualPoints.length >= 3 && (
          <Polygon
            coordinates={manualPoints}
            strokeColor="#1769E0"
            strokeWidth={2.5}
            fillColor="rgba(52, 120, 246, 0.22)"
            tappable={false}
          />
        )}
      </MapView>

      {selectedParcel && (
        <View style={styles.plotInfoCard}>
          <View style={styles.plotInfoHeader}>
            <Text style={styles.plotInfoTitle}>Selected Plot</Text>
            <Pressable
              onPress={() => {
                setSelectedParcel(null);
                setSelectedPlotId(null);
              }}
            >
              <Text style={styles.plotInfoClose}>Close</Text>
            </Pressable>
          </View>

          <Text style={styles.plotInfoLine}>Plot No: {selectedPin}</Text>
          {selectedAreaHectares !== null && (
            <Text style={styles.plotInfoLine}>
              Area: {selectedAreaHectares.toFixed(2)} ha
            </Text>
          )}
          <Text numberOfLines={1} style={styles.plotInfoLineMuted}>
            {[
              selectedParcel.properties.VIL_NAME,
              selectedParcel.properties.THENAME,
              selectedParcel.properties.DTENAME,
            ]
              .filter(Boolean)
              .join(' · ') || 'Village parcel attribute data'}
          </Text>
        </View>
      )}

      <View style={styles.manualDrawingToolbar}>
        <Text style={styles.manualDrawingLabel}>
          {isManualDrawing
            ? `Tap anywhere to add point ${getPointLabel(manualPoints.length)}`
            : manualPoints.length >= 3
            ? `Boundary · ${manualPoints.length} points`
            : 'Draw area'}
        </Text>
        <View style={styles.manualDrawingActions}>
          <Pressable
            onPress={() => {
              if (isManualDrawing) {
                setIsManualDrawing(false);
              } else {
                setManualPoints([]);
                setIsManualDrawing(true);
              }
            }}
            style={[styles.manualDrawingButton, styles.manualDrawingPrimary]}
          >
            <Text style={styles.manualDrawingButtonText}>
              {isManualDrawing
                ? 'Finish'
                : manualPoints.length
                ? 'New'
                : 'Draw'}
            </Text>
          </Pressable>
          <Pressable
            disabled={!manualPoints.length}
            onPress={() => setManualPoints(previous => previous.slice(0, -1))}
            style={[
              styles.manualDrawingButton,
              !manualPoints.length && styles.manualDrawingButtonDisabled,
            ]}
          >
            <Text style={styles.manualDrawingButtonText}>Undo</Text>
          </Pressable>
          <Pressable
            disabled={!manualPoints.length}
            onPress={() => {
              setManualPoints([]);
              setIsManualDrawing(false);
            }}
            style={[
              styles.manualDrawingButton,
              !manualPoints.length && styles.manualDrawingButtonDisabled,
            ]}
          >
            <Text style={styles.manualDrawingButtonText}>Clear</Text>
          </Pressable>
        </View>
      </View>

      {manualPoints.length >= 3 && (
        <View style={styles.manualAreaCard}>
          <Text
            style={styles.manualAreaEyebrow}
          >{`MEASURED AREA (${manualPoints.length} POINTS)`}</Text>
          <Text style={styles.manualAreaMain}>
            {manualAreaGuntha.toFixed(2)} Guntha
          </Text>
          <View style={styles.manualAreaDivider} />
          <View style={styles.manualAreaRow}>
            <Text style={styles.manualAreaLabel}>Square metres</Text>
            <Text style={styles.manualAreaValue}>
              {manualAreaSqM.toFixed(2)} m²
            </Text>
          </View>
          <View style={styles.manualAreaRow}>
            <Text style={styles.manualAreaLabel}>Square feet</Text>
            <Text style={styles.manualAreaValue}>
              {manualAreaSqFt.toFixed(2)} sq ft
            </Text>
          </View>
          <View style={styles.manualAreaRow}>
            <Text style={styles.manualAreaLabel}>Acres</Text>
            <Text style={styles.manualAreaValue}>
              {manualAreaAcres.toFixed(4)}
            </Text>
          </View>
          <View style={styles.manualAreaRow}>
            <Text style={styles.manualAreaLabel}>Hectares</Text>
            <Text style={styles.manualAreaValue}>
              {manualAreaHectares.toFixed(4)}
            </Text>
          </View>
          <Text style={styles.manualAreaFootnote}>
            Approximate area from marked GPS points
          </Text>
        </View>
      )}

      <View style={styles.viewSwitcher}>
        {(
          [
            ['street', 'Street'],
            ['satellite', 'Satellite'],
            ['boundary', 'Boundary'],
          ] as const
        ).map(([mode, label]) => (
          <Pressable
            key={mode}
            onPress={() => setMapViewMode(mode)}
            style={[
              styles.viewButton,
              mapViewMode === mode && styles.viewButtonActive,
            ]}
          >
            <Text
              style={[
                styles.viewButtonText,
                mapViewMode === mode && styles.viewButtonTextActive,
              ]}
            >
              {label}
            </Text>
          </Pressable>
        ))}
      </View>

      {/* {ENABLE_POLYGON_STRESS_HARNESS && (
        <View style={styles.debugScenarioSwitcher}>
          {([
            ['live', 'Live'],
            ['zero', '0'],
            ['hardcoded', '1-H'],
            ['first-real', '1-R'],
            ['progressive', 'N+'],
          ] as const).map(([mode, label]) => (
            <Pressable
              key={mode}
              onPress={() => setPolygonScenario(mode)}
              style={[
                styles.debugScenarioButton,
                polygonScenario === mode && styles.debugScenarioButtonActive,
              ]}
            >
              <Text
                style={[
                  styles.debugScenarioText,
                  polygonScenario === mode && styles.debugScenarioTextActive,
                ]}
              >
                {label}
              </Text>
            </Pressable>
          ))}
          {polygonScenario === 'progressive' && (
            <Text style={styles.debugScenarioCount}>{polygonsToRender.length}</Text>
          )}
        </View>
      )} */}

      {manualPoints.length < 3 && (
        <View style={styles.banner}>
          <View>
            <Text style={styles.badgeText}>VILLAGE CADASTRAL BOUNDARIES</Text>
            <Text style={styles.title}>{titleText}</Text>
            <Text numberOfLines={1} style={styles.place}>
              {placeText}
            </Text>
          </View>

          <View style={styles.bottomRow}>
            <Text style={styles.countText}>
              {polygonsToRender.length.toLocaleString('en-IN')}/
              {visiblePolygons.length.toLocaleString('en-IN')} visible ·{' '}
              {totalParcels.toLocaleString('en-IN')} loaded
            </Text>
            <Pressable
              onPress={() => fitVillage(true)}
              style={styles.fitButton}
            >
              <Text style={styles.fitButtonText}>Fit village</Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* <View style={styles.notice}>
        <Text style={styles.noticeText}>
          {zoomInWarning
            ? 'Zoom in to load cadastral boundaries smoothly'
            : 'Reference geometry only · not a certified land record'}
        </Text>
      </View> */}
    </View>
  );
}

export default VillageMapScreen;
