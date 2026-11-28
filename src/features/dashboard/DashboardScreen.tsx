import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { dashboardStyles as styles } from '../../app/styles';
import type { AppTab } from '../../navigation/AppTabs';

export function DashboardScreen({
  onNavigate,
}: {
  onNavigate: (tab: AppTab) => void;
}) {
  return (
    <View style={styles.page}>
      <Text style={styles.kicker}>PROFESSIONAL LAND SURVEY TOOLKIT</Text>
      <Text style={styles.title}>Work confidently, from field to record.</Text>
      <Text style={styles.copy}>
        Native, offline-ready measurement tools with live Maharashtra cadastral
        lookup when you’re connected.
      </Text>
      <Pressable style={styles.primary} onPress={() => onNavigate('explorer')}>
        <Text style={styles.primaryText}>Open Cadastral Explorer</Text>
      </Pressable>
      <Pressable
        style={styles.secondary}
        onPress={() => onNavigate('calculator')}
      >
        <Text style={styles.secondaryText}>Calculate plot area</Text>
      </Pressable>
      <Pressable
        style={styles.chainEntry}
        onPress={() => onNavigate('chainAane')}
      >
        <Text style={styles.chainEntryText}>साखळी + आणे तुलना तक्ता</Text>
      </Pressable>
      <View style={styles.info}>
        <Text style={styles.infoTitle}>Public MRSAC catalogue</Text>
        <Text style={styles.infoText}>
          Find a district, taluka and village, then inspect source parcel
          attributes. Government verification remains essential.
        </Text>
      </View>
    </View>
  );
}
