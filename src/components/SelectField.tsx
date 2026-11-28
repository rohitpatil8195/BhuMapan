import React, {useState} from 'react';
import {FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View} from 'react-native';
import type {CatalogItem} from '../types/cadastral';

type Props = {
  label: string;
  placeholder: string;
  value?: string;
  options: CatalogItem[];
  disabled?: boolean;
  onChange: (item: CatalogItem) => void;
};

export function SelectField({label, placeholder, value, options, disabled, onChange}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const selected = options.find(item => item.id === value);
  const filteredOptions = options.filter(item => item.name.toLowerCase().includes(query.trim().toLowerCase()));
  const close = () => {setOpen(false); setQuery('');};
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        disabled={disabled}
        onPress={() => {setQuery(''); setOpen(true);}}
        style={[styles.field, disabled && styles.disabled]}>
        <Text style={[styles.value, !selected && styles.placeholder]}>{selected?.name ?? placeholder}</Text>
        <Text style={styles.chevron}>⌄</Text>
      </Pressable>
      <Modal visible={open} animationType="slide" transparent onRequestClose={close}>
        <View style={styles.overlay}>
          <View style={styles.sheet}>
            <View style={styles.sheetHeader}><Text style={styles.title}>{label}</Text><Pressable onPress={close}><Text style={styles.close}>Close</Text></Pressable></View>
            <TextInput value={query} onChangeText={setQuery} autoFocus placeholder={`Search ${label.toLowerCase()}`} placeholderTextColor="#72837b" style={styles.search}/>
            <FlatList
              data={filteredOptions}
              keyExtractor={item => item.id}
              renderItem={({item}) => <Pressable style={styles.option} onPress={() => {onChange(item); close();}}><Text style={styles.optionText}>{item.name}</Text></Pressable>}
              ListEmptyComponent={<Text style={styles.empty}>{query ? 'No matching options.' : 'No options available.'}</Text>}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {marginTop: 14}, label: {fontSize: 13, fontWeight: '700', color: '#425466', marginBottom: 7},
  field: {minHeight: 50, borderRadius: 12, paddingHorizontal: 14, borderWidth: 1, borderColor: '#d7e1dd', backgroundColor: '#fff', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'},
  disabled: {backgroundColor: '#f1f4f2'}, value: {fontSize: 16, color: '#172B25'}, placeholder: {color: '#82918c'}, chevron: {fontSize: 21, color: '#46725e'},
  overlay: {flex: 1, backgroundColor: 'rgba(11,30,22,.38)', justifyContent: 'flex-end'}, sheet: {height: '68%', backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20},
  sheetHeader: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 12, borderBottomWidth: 1, borderColor: '#edf0ee'}, title: {fontSize: 18, fontWeight: '800', color: '#173b2c'}, close: {color: '#176948', fontWeight: '800'}, search: {height: 47, borderWidth: 1, borderColor: '#d7e1dd', borderRadius: 11, marginVertical: 12, paddingHorizontal: 13, fontSize: 16, color: '#203a2e'},
  option: {paddingVertical: 17, borderBottomWidth: 1, borderColor: '#edf0ee'}, optionText: {fontSize: 16, color: '#263a32'}, empty: {textAlign: 'center', marginTop: 28, color: '#697973'},
});
