import React from 'react';
import {Pressable, StyleSheet, Text} from 'react-native';
export function ResetAllButton({onPress}:{onPress:()=>void}) {return <Pressable accessibilityRole="button" onPress={onPress} style={styles.button}><Text style={styles.text}>↻  सर्व रीसेट करा · Reset All</Text></Pressable>}
const styles=StyleSheet.create({button:{backgroundColor:'#c9451f',borderRadius:13,minHeight:49,alignItems:'center',justifyContent:'center',marginTop:18,shadowColor:'#8e2817',shadowOpacity:.2,shadowRadius:7,elevation:3},text:{fontSize:15,fontWeight:'900',color:'#fff'}});
