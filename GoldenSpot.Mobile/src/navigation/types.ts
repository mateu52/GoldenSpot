import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps, NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import type { PhotoSpotResponse } from '../api/types';

/** `spot` (if passed from a list) is shown immediately while the fresh copy loads. */
export type SpotDetailsParams = { spotId: number; spot?: PhotoSpotResponse };

export type SpotsStackParamList = {
  /** `refreshAt` (any new value) makes the list reload, e.g. after a spot was added. */
  SpotsList: { refreshAt?: number } | undefined;
  SpotDetails: SpotDetailsParams;
};

export type ProfileStackParamList = {
  /** `notice` is shown as a success banner, e.g. after changing the username; `noticeAt` makes a repeat visible. */
  ProfileHome: { notice?: string; noticeAt?: number } | undefined;
  SpotDetails: SpotDetailsParams;
  EditUsername: undefined;
  ChangePassword: undefined;
};

export type RootTabParamList = {
  SpotsTab: NavigatorScreenParams<SpotsStackParamList>;
  AddSpotTab: undefined;
  ProfileTab: NavigatorScreenParams<ProfileStackParamList> | undefined;
};

export type SpotsStackScreenProps<T extends keyof SpotsStackParamList> = CompositeScreenProps<
  NativeStackScreenProps<SpotsStackParamList, T>,
  BottomTabScreenProps<RootTabParamList>
>;

export type ProfileStackScreenProps<T extends keyof ProfileStackParamList> = CompositeScreenProps<
  NativeStackScreenProps<ProfileStackParamList, T>,
  BottomTabScreenProps<RootTabParamList>
>;

/** SpotDetailsScreen is mounted in both the Spots and the Profile stack. */
export type SpotDetailsScreenProps = NativeStackScreenProps<{ SpotDetails: SpotDetailsParams }, 'SpotDetails'>;

export type RootTabScreenProps<T extends keyof RootTabParamList> = BottomTabScreenProps<RootTabParamList, T>;
