import { asMutation, queryClient } from '#lib/queries/client.ts';
import { QueryKeys } from '#lib/queries/query-keys.ts';
import { getAllAnimals, getAnimal, updateAnimal } from '@immich/sdk';
import { queryOptions, type MutationMeta } from '@tanstack/svelte-query';

type GetAllAnimalsParams = Parameters<typeof getAllAnimals>[0];

const invalidateAnimals = () => queryClient.invalidateQueries({ queryKey: QueryKeys.animals() });

export const getAllAnimalsQuery = (params: GetAllAnimalsParams) =>
  queryOptions({
    queryKey: QueryKeys.animals(params),
    queryFn: ({ signal }) => getAllAnimals(params, { signal }),
  });

export const getAnimalQuery = (id: string) =>
  queryOptions({
    queryKey: QueryKeys.animal({ id }),
    queryFn: ({ signal }) => getAnimal({ id }, { signal }),
  });

export const updateAnimalMutation = (meta?: MutationMeta) =>
  asMutation(updateAnimal, { onSuccess: invalidateAnimals, meta });
