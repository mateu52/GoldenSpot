import { Ionicons } from '@expo/vector-icons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import AddSpotScreen from '../screens/AddSpotScreen';
import ProfileScreen from '../screens/ProfileScreen';
import SpotDetailsScreen from '../screens/SpotDetailsScreen';
import SpotsListScreen from '../screens/SpotsListScreen';
import { colors } from '../theme';
import type { RootTabParamList, SpotsStackParamList } from './types';

const Stack = createNativeStackNavigator<SpotsStackParamList>();
const Tab = createBottomTabNavigator<RootTabParamList>();

function SpotsStack() {
  return (
    <Stack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.gold,
        headerTitleStyle: { color: colors.text },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="SpotsList" component={SpotsListScreen} options={{ title: 'GoldenSpot' }} />
      <Stack.Screen
        name="SpotDetails"
        component={SpotDetailsScreen}
        options={({ route }) => ({ title: route.params.spot?.title ?? 'Spot', headerBackTitle: 'Spoty' })}
      />
    </Stack.Navigator>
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
        component={ProfileScreen}
        options={{
          title: 'Profil',
          tabBarIcon: ({ color, size }) => <Ionicons name="person-circle-outline" color={color} size={size} />,
        }}
      />
    </Tab.Navigator>
  );
}
