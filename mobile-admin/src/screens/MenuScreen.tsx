import React, { useCallback, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { IndianRupee, Pencil, UtensilsCrossed, X } from 'lucide-react-native';
import { price, type Api, type Category, type MenuItem } from '../api';
import {
  Button,
  EmptyState,
  ErrorBanner,
  FilterChips,
  LoadingView,
  StatusBadge,
} from '../components/ui';
import { cardShadow, elevatedShadow, radii, type ThemePalette } from '../theme';
import { useResource } from '../useResource';
import { errorNote } from '../utils';

export function MenuScreen({
  api,
  theme,
}: {
  api: Api;
  theme: ThemePalette;
}) {
  const load = useCallback(() => api.get<Category[]>('/menu'), [api]);
  const res = useResource(load);
  const [category, setCategory] = useState('');
  const [editing, setEditing] = useState<MenuItem | null>(null);
  const [input, setInput] = useState('');
  const [sheetError, setSheetError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const guard = useRef(false);

  const categories = res.data ?? [];
  const active =
    categories.find(entry => entry.id === category) ?? categories[0];

  async function save(
    item: MenuItem,
    changes: { isAvailable: boolean } | { price: number },
  ) {
    if (guard.current) return;
    guard.current = true;
    setBusy(true);
    setError('');
    setSheetError('');
    try {
      await api.patch('/menu/items/' + encodeURIComponent(item.id), changes);
      setEditing(null);
      await res.reload('refresh');
    } catch (e) {
      const msg = errorNote(e);
      if ('price' in changes) {
        setSheetError(msg);
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
      guard.current = false;
    }
  }

  function submitPrice() {
    const clean = input.trim();
    if (!editing) return;
    if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(clean)) {
      setSheetError('Enter a valid price with up to two decimal places.');
      return;
    }
    save(editing, { price: Number(clean) });
  }

  function confirmToggleAvailability(item: MenuItem) {
    const nextState = !item.isAvailable;
    Alert.alert(
      nextState ? 'Mark available?' : 'Mark unavailable?',
      `${item.name} will be marked ${nextState ? 'in stock' : 'out of stock'} across ordering channels.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: nextState ? 'Mark available' : 'Mark out',
          onPress: () => {
            save(item, { isAvailable: nextState });
          },
        },
      ],
    );
  }

  return (
    <View style={styles.flex}>
      <FlatList
        data={active?.items ?? []}
        keyExtractor={item => item.id}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={res.refreshing}
            onRefresh={() => res.reload('refresh')}
            tintColor={theme.primary}
            colors={[theme.primary]}
          />
        }
        ListHeaderComponent={
          <View style={styles.header}>
            <ErrorBanner
              message={res.error}
              onRetry={() => res.reload('load')}
              theme={theme}
            />
            <ErrorBanner message={error} theme={theme} />
            {categories.length > 0 && (
              <FilterChips
                values={categories.map(c => c.id)}
                labels={Object.fromEntries(categories.map(c => [c.id, c.name]))}
                counts={Object.fromEntries(
                  categories.map(c => [c.id, c.items.length]),
                )}
                active={active?.id ?? ''}
                onChange={val => setCategory(val)}
                theme={theme}
              />
            )}
          </View>
        }
        renderItem={({ item }) => (
          <View
            style={[
              styles.itemCard,
              cardShadow,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                opacity: item.isAvailable ? 1 : 0.78,
              },
            ]}
          >
            <View style={styles.itemTop}>
              <View style={styles.itemInfo}>
                <Text
                  style={[styles.itemName, { color: theme.text }]}
                  numberOfLines={2}
                >
                  {item.name}
                </Text>
                {!!item.description && (
                  <Text
                    style={[styles.itemDesc, { color: theme.textMuted }]}
                    numberOfLines={2}
                  >
                    {item.description}
                  </Text>
                )}
              </View>
              <Text style={[styles.itemPrice, { color: theme.primaryDark }]}>
                {price(item.price)}
              </Text>
            </View>

            <View
              style={[styles.itemFooter, { borderTopColor: theme.border }]}
            >
              <View style={styles.switchWrap}>
                <Switch
                  accessibilityLabel={`${item.name} availability`}
                  value={item.isAvailable}
                  disabled={busy}
                  onValueChange={() => confirmToggleAvailability(item)}
                  trackColor={{ false: theme.border, true: theme.primary }}
                  thumbColor="#FFFFFF"
                />
                <StatusBadge
                  label={item.isAvailable ? 'Available' : 'Out of Stock'}
                  tone={item.isAvailable ? 'success' : 'danger'}
                  dot
                  theme={theme}
                />
              </View>

              <Button
                title="Edit price"
                variant="outline"
                size="sm"
                icon={Pencil}
                theme={theme}
                disabled={busy}
                onPress={() => {
                  setSheetError('');
                  setEditing(item);
                  setInput(String(item.price));
                }}
              />
            </View>
          </View>
        )}
        ListEmptyComponent={
          res.loading ? (
            <LoadingView label="Loading menu catalog…" theme={theme} />
          ) : !res.error ? (
            <EmptyState
              icon={UtensilsCrossed}
              title="No menu items"
              description="This category doesn't have any items yet."
              theme={theme}
            />
          ) : undefined
        }
      />

      {/* Native Bottom-Sheet Price Editor */}
      <Modal
        visible={!!editing}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!busy) setEditing(null);
        }}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <Pressable
            style={[StyleSheet.absoluteFill, styles.modalBackdrop]}
            onPress={() => {
              if (!busy) setEditing(null);
            }}
          />
          <View
            style={[
              styles.sheet,
              elevatedShadow,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View
              style={[styles.grabHandle, { backgroundColor: theme.border }]}
            />
            <View style={styles.sheetHeader}>
              <View style={styles.flex}>
                <Text style={[styles.sheetTitle, { color: theme.text }]}>
                  Edit item price
                </Text>
                <Text
                  style={[styles.sheetSub, { color: theme.textMuted }]}
                  numberOfLines={1}
                >
                  {editing?.name}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close"
                hitSlop={10}
                onPress={() => {
                  if (!busy) setEditing(null);
                }}
              >
                <X size={20} color={theme.textMuted} strokeWidth={1.8} />
              </Pressable>
            </View>

            <ErrorBanner message={sheetError} theme={theme} />

            <View style={styles.sheetFieldGroup}>
              <Text style={[styles.sheetLabel, { color: theme.text }]}>
                Price (INR)
              </Text>
              <View
                style={[
                  styles.priceInputWrap,
                  { backgroundColor: theme.surfaceSubtle, borderColor: theme.border },
                ]}
              >
                <IndianRupee size={16} color={theme.primary} strokeWidth={1.8} />
                <TextInput
                  accessibilityLabel="New price in rupees"
                  value={input}
                  onChangeText={val => {
                    setInput(val);
                    setSheetError('');
                  }}
                  keyboardType="decimal-pad"
                  autoFocus
                  maxLength={11}
                  onSubmitEditing={submitPrice}
                  style={[styles.priceInput, { color: theme.text }]}
                />
              </View>
            </View>

            <View style={styles.sheetActions}>
              <Button
                title="Cancel"
                variant="outline"
                theme={theme}
                disabled={busy}
                onPress={() => setEditing(null)}
                style={styles.sheetBtn}
              />
              <Button
                title={busy ? 'Saving…' : 'Save price'}
                theme={theme}
                loading={busy}
                onPress={submitPrice}
                style={styles.sheetBtn}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  listContent: {
    padding: 16,
    gap: 10,
    paddingBottom: 24,
  },
  header: {
    gap: 10,
    marginBottom: 4,
  },
  itemCard: {
    borderWidth: 1,
    borderRadius: radii.card,
    padding: 14,
    gap: 12,
  },
  itemTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  itemInfo: {
    flex: 1,
    gap: 4,
  },
  itemName: {
    fontSize: 15,
    fontWeight: '600',
  },
  itemDesc: {
    fontSize: 12,
    lineHeight: 17,
  },
  itemPrice: {
    fontSize: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  itemFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  switchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalBackdrop: {
    backgroundColor: 'rgba(41, 39, 37, 0.42)',
  },
  sheet: {
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
    borderTopWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: Platform.OS === 'ios' ? 32 : 24,
    gap: 16,
  },
  grabHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 4,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  sheetSub: {
    fontSize: 13,
    marginTop: 2,
  },
  sheetFieldGroup: {
    gap: 6,
  },
  sheetLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  priceInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: radii.control,
    paddingHorizontal: 14,
    height: 50,
  },
  priceInput: {
    flex: 1,
    fontSize: 18,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    paddingVertical: 0,
  },
  sheetActions: {
    flexDirection: 'row',
    gap: 10,
  },
  sheetBtn: {
    flex: 1,
  },
});
