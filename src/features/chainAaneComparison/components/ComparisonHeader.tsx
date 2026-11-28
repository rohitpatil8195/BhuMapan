import React from 'react';
import {StyleSheet, Text, View} from 'react-native';

export function ComparisonHeader() {return <View style={styles.row}><Text style={[styles.cell,styles.number]}>#</Text><Text style={styles.cell}>साखळी</Text><Text style={styles.cell}>आणे</Text><Text style={[styles.cell,styles.result]}>मीटर</Text></View>}
const styles=StyleSheet.create({row:{flexDirection:'row',alignItems:'center',backgroundColor:'#c9451f',borderTopLeftRadius:13,borderTopRightRadius:13,paddingVertical:11},cell:{flex:1,textAlign:'center',fontSize:12,fontWeight:'900',color:'#fff'},number:{flex:.42},result:{flex:1.18}});
