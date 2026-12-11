import { CommonActions, type NavigationProp, type ParamListBase } from '@react-navigation/native';

/**
 * Makes the Spots list reload (bumps its `refreshAt` param) if it is in the same stack as `navigation`,
 * e.g. after a spot's photo was changed, it was edited or deleted. In the Profile stack there is no
 * SpotsList: the profiles reload themselves on focus.
 */
export function refreshSpotsList(navigation: Pick<NavigationProp<ParamListBase>, 'getState' | 'dispatch'>) {
  const routes: { name: string; key: string }[] = navigation.getState().routes;
  const listRoute = routes.find((r) => r.name === 'SpotsList');
  if (listRoute) {
    navigation.dispatch({ ...CommonActions.setParams({ refreshAt: Date.now() }), source: listRoute.key });
  }
}
