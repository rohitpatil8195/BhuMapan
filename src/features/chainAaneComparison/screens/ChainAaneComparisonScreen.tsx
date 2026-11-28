import React from 'react';
import {ScrollView, StyleSheet, Text} from 'react-native';
import {ComparisonTable} from '../components/ComparisonTable';
import {ConversionInfoBanner} from '../components/ConversionInfoBanner';
import {ResetAllButton} from '../components/ResetAllButton';
import {useChainAaneComparison} from '../hooks/useChainAaneComparison';

export function ChainAaneComparisonScreen() {const comparison=useChainAaneComparison();return <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled"><Text style={styles.eyebrow}>FIELD COMPARISON TOOL</Text><Text style={styles.title}>साखळी + आणे तुलना तक्ता</Text><Text style={styles.subtitle}>Sakhali + Aane · 10 Row Comparison</Text><ConversionInfoBanner/><ComparisonTable rows={comparison.rows} onChange={(id,field,value)=>comparison.update(id,field,value)} onBlur={comparison.normalize}/><ResetAllButton onPress={comparison.reset}/><Text style={styles.note}>मीटरचे मूल्य मोजणीसाठी आहे. कायदेशीर सीमा पडताळण्यासाठी अधिकृत सर्वेक्षण नोंदी वापरा.</Text></ScrollView>}
const styles=StyleSheet.create({page:{backgroundColor:'#fff8ef',flexGrow:1,padding:16,paddingBottom:35},eyebrow:{fontSize:11,fontWeight:'900',letterSpacing:1.1,color:'#c75b1b',marginTop:8},title:{fontSize:26,lineHeight:34,fontWeight:'900',color:'#9b321b',marginTop:5},subtitle:{fontSize:14,fontWeight:'700',color:'#a96732',marginTop:2},note:{fontSize:12,lineHeight:18,color:'#926a4e',marginTop:17,textAlign:'center'}});
