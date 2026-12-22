// Copyright (c) 2026 Space Idle Botanist Project. All Rights Reserved.

#include "Core/SIBGameInstance.h"

#include "Core/SIBSaveGame.h"
#include "Core/IdleEconomySubsystem.h"
#include "Data/SIBStartingInventoryRow.h"
#include "Engine/DataTable.h"
#include "Kismet/GameplayStatics.h"
#include "SpaceIdleBotanist.h"

void USIBGameInstance::Init()
{
	Super::Init();

	LoadOrCreateSaveGame();

	if (UIdleEconomySubsystem* Economy = GetSubsystem<UIdleEconomySubsystem>())
	{
		Economy->RecalculateOfflineProgress();
	}
}

void USIBGameInstance::Shutdown()
{
	WriteSaveGame();
	Super::Shutdown();
}

bool USIBGameInstance::WriteSaveGame()
{
	if (!ActiveSaveGame)
	{
		return false;
	}

	if (const UIdleEconomySubsystem* Economy = GetSubsystem<UIdleEconomySubsystem>())
	{
		Economy->FlushToSave(ActiveSaveGame);
	}

	ActiveSaveGame->LastSessionUtcTicks = FDateTime::UtcNow().GetTicks();
	const bool bSaved = UGameplayStatics::SaveGameToSlot(ActiveSaveGame, SaveSlotName, SaveUserIndex);
	if (!bSaved)
	{
		UE_LOG(LogSIB, Warning, TEXT("Failed to write save game to slot '%s'."), *SaveSlotName);
	}
	return bSaved;
}

USIBSaveGame* USIBGameInstance::LoadOrCreateSaveGame()
{
	if (ActiveSaveGame)
	{
		return ActiveSaveGame;
	}

	if (UGameplayStatics::DoesSaveGameExist(SaveSlotName, SaveUserIndex))
	{
		ActiveSaveGame = Cast<USIBSaveGame>(UGameplayStatics::LoadGameFromSlot(SaveSlotName, SaveUserIndex));
	}

	if (!ActiveSaveGame)
	{
		ActiveSaveGame = Cast<USIBSaveGame>(UGameplayStatics::CreateSaveGameObject(USIBSaveGame::StaticClass()));
		UE_LOG(LogSIB, Log, TEXT("Created a fresh save game for slot '%s'."), *SaveSlotName);
		if (ActiveSaveGame)
		{
			SeedStartingInventory(*ActiveSaveGame);
		}
	}

	return ActiveSaveGame;
}

void USIBGameInstance::SeedStartingInventory(USIBSaveGame& Save) const
{
	const UDataTable* Table = StartingInventoryTable.LoadSynchronous();
	if (!Table)
	{
		UE_LOG(LogSIB, Warning, TEXT("StartingInventoryTable is not assigned; the new save starts empty."));
		return;
	}

	Table->ForeachRow<FStartingInventoryRow>(TEXT("USIBGameInstance::SeedStartingInventory"),
		[&Save](const FName& ResourceRow, const FStartingInventoryRow& Row)
		{
			Save.ResourceLedger.Add(ResourceRow, Row.Amount);
		});
}

UDataTable* USIBGameInstance::GetResourceTable() const
{
	return ResourceTable.LoadSynchronous();
}

UDataTable* USIBGameInstance::GetMachineTable() const
{
	return MachineTable.LoadSynchronous();
}

UDataTable* USIBGameInstance::GetSectorTable() const
{
	return SectorTable.LoadSynchronous();
}
