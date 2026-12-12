import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps, NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import type { PhotoSpotResponse } from '../api/types';

/** `spot` (if passed from a list) is shown immediately while the fresh copy loads. */
export type SpotDetailsParams = { spotId: number; spot?: PhotoSpotResponse };
/** `username` (if known) is used as the title before the profile loads. */
export type UserProfileParams = { userId: number; username?: string };
/** Starting point and optional spot context (title, photo for the light mood preview) of the Light planner. */
export type LightPlannerParams = { latitude?: number; longitude?: number; title?: string; imageUrl?: string } | undefined;
/** The spot as currently shown; the form starts from it. */
export type EditSpotParams = { spot: PhotoSpotResponse };

/**
 * Screens mounted in both the Spots and the Profile stack. They open each other with `push`
 * (spot -> author -> spot -> ...), so "back" walks the chain in order.
 */
export type SharedStackParamList = {
  SpotDetails: SpotDetailsParams;
  UserProfile: UserProfileParams;
  EditSpot: EditSpotParams;
  LightPlanner: LightPlannerParams;
};

export type SpotsStackParamList = {
  /** `refreshAt` (any new value) makes the list reload, e.g. after a spot was added. */
  SpotsList: { refreshAt?: number } | undefined;
  SpotDetails: SpotDetailsParams;
  UserProfile: UserProfileParams;
  EditSpot: EditSpotParams;
  LightPlanner: LightPlannerParams;
};

export type ProfileStackParamList = {
  /** `notice` is shown as a success banner, e.g. after changing the username; `noticeAt` makes a repeat visible. */
  ProfileHome: { notice?: string; noticeAt?: number } | undefined;
  SpotDetails: SpotDetailsParams;
  UserProfile: UserProfileParams;
  EditSpot: EditSpotParams;
  LightPlanner: LightPlannerParams;
  EditUsername: undefined;
  ChangePassword: undefined;
  /** Self-service account deletion (password confirmation). */
  DeleteAccount: undefined;
  /** Admin panel: user accounts (only reachable for admins). */
  AdminUsers: undefined;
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

/** Props of a screen from SharedStackParamList; it can also switch tabs (e.g. to the own profile). */
export type SharedScreenProps<T extends keyof SharedStackParamList> = CompositeScreenProps<
  NativeStackScreenProps<SharedStackParamList, T>,
  BottomTabScreenProps<RootTabParamList>
>;

export type SpotDetailsScreenProps = SharedScreenProps<'SpotDetails'>;
export type UserProfileScreenProps = SharedScreenProps<'UserProfile'>;
export type EditSpotScreenProps = SharedScreenProps<'EditSpot'>;
export type LightPlannerScreenProps = SharedScreenProps<'LightPlanner'>;

export type RootTabScreenProps<T extends keyof RootTabParamList> = BottomTabScreenProps<RootTabParamList, T>;
