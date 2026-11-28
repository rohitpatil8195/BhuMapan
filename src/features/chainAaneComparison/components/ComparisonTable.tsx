import React from 'react';
import {StyleSheet, View} from 'react-native';
import type {CalculatedComparisonRow} from '../types/comparison.types';
import {ComparisonHeader} from './ComparisonHeader';
import {ComparisonRow} from './ComparisonRow';
export function ComparisonTable({rows,onChange,onBlur}:{rows:CalculatedComparisonRow[];onChange:(id:number,field:'sakhali'|'aane',value:string)=>void;onBlur:(id:number)=>void}) {return <View style={styles.table}><ComparisonHeader/>{rows.map(row=><ComparisonRow key={row.id} row={row} onChange={(field,value)=>onChange(row.id,field,value)} onBlur={()=>onBlur(row.id)}/>)}</View>}
const styles=StyleSheet.create({table:{marginTop:18,borderWidth:1,borderColor:'#f1b55d',borderRadius:14,overflow:'hidden',elevation:2,shadowColor:'#9e5416',shadowOpacity:.09,shadowRadius:8}});
