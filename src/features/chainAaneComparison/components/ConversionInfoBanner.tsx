import React from 'react';
import {StyleSheet, Text, View} from 'react-native';

export function ConversionInfoBanner() {return <View style={styles.box}><Text style={styles.title}>मोजणीचे नियम · Conversion rules</Text><Text style={styles.copy}>16 आणे = 1 साखळी  •  1 साखळी = 33 फुट  •  1 फुट = 0.3048 मीटर</Text><Text style={styles.small}>15 पेक्षा जास्त आणे दिल्यास ते आपोआप साखळीत रूपांतरित होतील.</Text></View>}
const styles=StyleSheet.create({box:{backgroundColor:'#fff1d6',borderWidth:1,borderColor:'#f4c45b',borderRadius:15,padding:14,marginTop:16},title:{fontWeight:'900',fontSize:14,color:'#a24b12'},copy:{fontSize:13,lineHeight:20,color:'#794314',marginTop:5},small:{fontSize:12,lineHeight:18,color:'#9a5a1b',marginTop:6}});
