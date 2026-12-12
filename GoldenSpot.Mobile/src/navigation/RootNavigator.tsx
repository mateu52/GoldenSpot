import { Ionicons } from '@expo/vector-icons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator, type NativeStackNavigationOptions } from '@react-navigation/native-stack';

import AddSpotScreen from '../screens/AddSpotScreen';
import AdminUsersScreen from '../screens/AdminUsersScreen';
import ChangePasswordScreen from '../screens/ChangePasswordScreen';
import DeleteAccountScreen from '../screens/DeleteAccountScreen';
import EditSpotScreen from '../screens/EditSpotScreen';
import LightPlannerScreen from '../screens/LightPlannerScreen';
import EditUsernameScreen from '../screens/EditUsernameScreen';
import ProfileScreen from '../screens/ProfileScreen';
import SpotDetailsScreen from '../screens/SpotDetailsScreen';
import SpotsListScreen from '../screens/SpotsListScreen';
import UserProfileScreen from '../screens/UserProfileScreen';
import { colors } from '../theme';
import type { ProfileStackParamList, RootTabParamList, SpotsStackParamList } from './types';

const SpotsStackNav = createNativeStackNavigator<SpotsStackParamList>();
const ProfileStackNav = createNativeStackNavigator<ProfileStackParamList>();
const Tab = createBottomTabNavigator<RootTabParamList>();

const stackScreenOptions: NativeStackNavigationOptions = {
  headerStyle: { backgroundColor: colors.background },
  headerTintColor: colors.gold,
  headerTitleStyle: { color: colors.text },
  headerShadowVisible: false,
  contentStyle: { backgroundColor: colors.background },
};

const spotDetailsOptions = ({ route }: { route: { params: { spot?: { title: string } } } }) => ({
  title: route.params.spot?.title ?? 'Spot',
});

// The screen sets the real "@username" once loaded (the param is missing when opened by id only).
const userProfileOptions = ({ route }: { route: { params: { username?: string } } }) => ({
  title: route.params.username ? `@${route.params.username}` : 'Profil użytkownika',
});

function SpotsStack() {
  return (
    <SpotsStackNav.Navigator screenOptions={stackScreenOptions}>
      <SpotsStackNav.Screen name="SpotsList" component={SpotsListScreen} options={{ title: 'GoldenSpot' }} />
      <SpotsStackNav.Screen
        name="SpotDetails"
        component={SpotDetailsScreen}
        options={(props) => ({ ...spotDetailsOptions(props), headerBackTitle: 'Spoty' })}
      />
      <SpotsStackNav.Screen name="UserProfile" component={UserProfileScreen} options={userProfileOptions} />
      <SpotsStackNav.Screen name="EditSpot" component={EditSpotScreen} options={{ title: 'Edytuj spot' }} />
      <SpotsStackNav.Screen name="LightPlanner" component={LightPlannerScreen} options={{ title: 'Planer światła' }} />
    </SpotsStackNav.Navigator>
  );
}

function ProfileStack() {
  return (
    <ProfileStackNav.Navigator screenOptions={stackScreenOptions}>
      <ProfileStackNav.Screen name="ProfileHome" component={ProfileScreen} options={{ title: 'Profil' }} />
      <ProfileStackNav.Screen
        name="SpotDetails"
        component={SpotDetailsScreen}
        options={(props) => ({ ...spotDetailsOptions(props), headerBackTitle: 'Profil' })}
      />
      <ProfileStackNav.Screen name="UserProfile" component={UserProfileScreen} options={userProfileOptions} />
      <ProfileStackNav.Screen name="EditSpot" component={EditSpotScreen} options={{ title: 'Edytuj spot' }} />
      <ProfileStackNav.Screen name="LightPlanner" component={LightPlannerScreen} options={{ title: 'Planer światła' }} />
      <ProfileStackNav.Screen name="EditUsername" component={EditUsernameScreen} options={{ title: 'Zmień nick' }} />
      <ProfileStackNav.Screen name="ChangePassword" component={ChangePasswordScreen} options={{ title: 'Zmień hasło' }} />
      <ProfileStackNav.Screen name="DeleteAccount" component={DeleteAccountScreen} options={{ title: 'Usuń konto' }} />
      <ProfileStackNav.Screen
        name="AdminUsers"
        component={AdminUsersScreen}
        options={{ title: 'Panel administratora' }}
      />
    </ProfileStackNav.Navigator>
  );
}

export default function RootNavigator() {
  return (
    <Tab.Navigator
      screenOptions={{
        tabBarActiveTintColor: colors.gold,
        tabBarInactiveTintColor: colors.textFaint,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        headerStyle: { backgroundColor: colors.background },
        headerTitleStyle: { color: colors.text },
        headerShadowVisible: false,
      }}
    >
      <Tab.Screen
        name="SpotsTab"
        component={SpotsStack}
        options={{
          title: 'Spoty',
          headerShown: false,
          tabBarIcon: ({ color, size }) => <Ionicons name="aperture-outline" color={color} size={size} />,
        }}
      />
      <Tab.Screen
        name="AddSpotTab"
        component={AddSpotScreen}
        options={{
          title: 'Dodaj spot',
          tabBarIcon: ({ color, size }) => <Ionicons name="add-circle" color={color} size={size + 6} />,
        }}
      />
      <Tab.Screen
        name="ProfileTab"
        component={ProfileStack}
        options={{
          title: 'Profil',
          headerShown: false,
          tabBarIcon: ({ color, size }) => <Ionicons name="person-circle-outline" color={color} size={size} />,
        }}
      />
    </Tab.Navigator>
  );
}
