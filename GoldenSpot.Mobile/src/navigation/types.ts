import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps, NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import type { PhotoSpotResponse } from '../api/types';

export type SpotsStackParamList = {
  /** `refreshAt` (any new value) makes the list reload, e.g. after a spot was added. */
  SpotsList: { refreshAt?: number } | undefined;
  /** `spot` (if passed from the list) is shown immediately while the fresh copy loads. */
  SpotDetails: { spotId: number; spot?: PhotoSpotResponse };
};

export type RootTabParamList = {
  SpotsTab: NavigatorScreenParams<SpotsStackParamList>;
  AddSpotTab: undefined;
  ProfileTab: undefined;
};

export type SpotsStackScreenProps<T extends keyof SpotsStackParamList> = CompositeScreenProps<
  NativeStackScreenProps<SpotsStackParamList, T>,
  BottomTabScreenProps<RootTabParamList>
>;

export type RootTabScreenProps<T extends keyof RootTabParamList> = BottomTabScreenProps<RootTabParamList, T>;
