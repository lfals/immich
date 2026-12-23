<script lang="ts">
  import ImageThumbnail from '#lib/components/assets/thumbnail/ImageThumbnail.svelte';
  import UserPageLayout from '#lib/components/layouts/UserPageLayout.svelte';
  import { getAllAnimalsQuery, updateAnimalMutation } from '#lib/queries/animal.query.ts';
  import { createPreloadedQuery, executeMutation } from '#lib/queries/client.ts';
  import { Route } from '#lib/route.ts';
  import { getAnimalThumbnailUrl } from '#lib/utils.ts';
  import { getAnimalLabel } from '#lib/utils/animal.ts';
  import type { AnimalResponseDto } from '@immich/sdk';
  import { IconButton } from '@immich/ui';
  import { mdiEyeOffOutline, mdiEyeOutline } from '@mdi/js';
  import { t } from 'svelte-i18n';

  let showHidden = $state(false);

  const query = createPreloadedQuery(() => getAllAnimalsQuery({ withHidden: true }));
  const animals = $derived(query.data?.animals ?? []);
  const visibleAnimals = $derived(showHidden ? animals : animals.filter(({ isHidden }) => !isHidden));
  const hiddenCount = $derived(query.data?.hidden ?? 0);

  const rename = async (animal: AnimalResponseDto, name: string) => {
    const trimmed = name.trim();
    if (trimmed === animal.name) {
      return;
    }
    await executeMutation(() => updateAnimalMutation(), [{ id: animal.id, animalUpdateDto: { name: trimmed } }]);
  };

  const toggleHidden = async (animal: AnimalResponseDto) => {
    await executeMutation(
      () => updateAnimalMutation(),
      [{ id: animal.id, animalUpdateDto: { isHidden: !animal.isHidden } }],
    );
  };

  const label = (animal: AnimalResponseDto) => getAnimalLabel($t, animal);
</script>

<UserPageLayout title={$t('animals')} description={`(${visibleAnimals.length.toLocaleString()})`}>
  {#snippet buttons()}
    {#if hiddenCount > 0}
      <IconButton
        shape="round"
        color="secondary"
        variant="ghost"
        aria-label={showHidden ? $t('hide_hidden_animals') : $t('show_hidden_animals')}
        icon={showHidden ? mdiEyeOffOutline : mdiEyeOutline}
        onclick={() => (showHidden = !showHidden)}
      />
    {/if}
  {/snippet}

  {#if visibleAnimals.length > 0}
    <div class="grid grid-cols-2 gap-1 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-8">
      {#each visibleAnimals as animal (animal.id)}
        <div id="animal-card" class="relative p-2" class:opacity-50={animal.isHidden}>
          <a href={Route.search({ animalIds: [animal.id] })} draggable="false" class="group block">
            <div class="relative size-full rounded-xl brightness-95 filter">
              <ImageThumbnail
                shadow
                url={getAnimalThumbnailUrl(animal)}
                altText={label(animal)}
                title={label(animal)}
                widthStyle="100%"
                circle
                preload={false}
              />
            </div>
          </a>
          <div class="absolute inset-e-3 top-3">
            <IconButton
              shape="round"
              size="small"
              color="secondary"
              variant="filled"
              aria-label={animal.isHidden ? $t('show_animal') : $t('hide_animal')}
              icon={animal.isHidden ? mdiEyeOutline : mdiEyeOffOutline}
              onclick={() => toggleHidden(animal)}
            />
          </div>
          <input
            type="text"
            class="mt-2 w-full rounded-lg bg-transparent px-2 py-1 text-center text-sm font-medium text-immich-primary outline-none focus:bg-gray-100 dark:text-immich-dark-primary dark:focus:bg-gray-800"
            value={animal.name}
            placeholder={getAnimalLabel($t, { name: '', species: animal.species })}
            aria-label={$t('animal_name')}
            onchange={(event) => rename(animal, event.currentTarget.value)}
            onkeydown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
          />
          <p class="text-center text-xs text-gray-500 dark:text-gray-400">
            {$t('animal_photo_count', { values: { count: animal.assetCount } })}
          </p>
        </div>
      {/each}
    </div>
  {:else}
    <div class="flex min-h-[calc(66vh-11rem)] w-full place-content-center items-center dark:text-white">
      <div class="flex flex-col content-center items-center text-center">
        <p class="mt-5 text-3xl font-medium">{$t('animals_empty_title')}</p>
        <p class="mt-3 max-w-md text-sm">{$t('animals_empty_description')}</p>
      </div>
    </div>
  {/if}
</UserPageLayout>
